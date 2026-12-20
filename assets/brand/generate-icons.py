"""
Genera los PNG de marca a partir del símbolo vectorial (las mismas formas que
src/app/shared/presentation/components/brand-mark.tsx). Usa Chrome sin ventana y Pillow.
Uso: python assets/brand/generate-icons.py   (escribe en assets/images/)
Tras cambiarlos: npx expo prebuild --clean --platform android
"""
import subprocess, os
from PIL import Image
os.chdir(os.path.dirname(os.path.abspath(__file__)))
OUT='../images/'
CH=r"C:\Program Files\Google\Chrome\Application\chrome.exe"
T='#0F766E'; F='#F59E0B'
T_DARK='#479E96'  # `primary` del tema oscuro: el verde de marca no contrasta sobre #121515
OUTER='M140,98.5 H256 A154,157.5 0 0 1 256,413.5 H140 A38,38 0 0 1 102,375.5 V136.5 A38,38 0 0 1 140,98.5 Z'
HOLE='M157,154.6 H256 A98.7,101.4 0 0 1 256,357.4 H157 Z'
FLAME='M234.7,188.5 C251,193 268.3,211 268.3,232 C268.3,240 265.3,245 265.3,250 C265.3,254 267.5,256.6 271,256.6 C278,256.6 285,247 284.5,231 C296,241 303.7,257 303.7,274 C303.7,302 280,324.1 251.2,324.1 C222,324.1 199,301 199,272.5 C199,239 235,232 236.2,203 C236.2,198 235.7,193 234.7,188.5 Z'
def mark(d, flame=F):
    return f'<path d="{OUTER} {HOLE}" fill="{d}" fill-rule="evenodd"/><path d="{FLAME}" fill="{flame}"/>'
def render(name, inner, size=1024, box='0 0 512 512'):
    html=f'<html><body style="margin:0;background:transparent"><svg width="{size}" height="{size}" viewBox="{box}">{inner}</svg></body></html>'
    open('r.html','w').write(html)
    out=os.path.abspath(OUT+name)
    # Chrome tiene un ancho mínimo de ventana: se dibuja a 1024 y se reduce después.
    subprocess.run([CH,'--headless=new','--disable-gpu','--hide-scrollbars','--default-background-color=00000000',f'--screenshot={out}',f'--window-size={size},{size}','file:///'+os.path.abspath('r.html').replace(os.sep,'/')],capture_output=True)
    i=Image.open(out); print(name,i.size,i.mode,i.getpixel((2,2)))
CROP='96 96 320 320'  # el símbolo solo, sin el margen de la placa
render('icon.png', f'<rect width="512" height="512" fill="{T}"/>{mark("#fff")}')
render('splash-icon.png', mark(T), box=CROP)
render('splash-icon-dark.png', mark(T_DARK), box=CROP)
# Ícono adaptable: dentro del círculo seguro (66 de 108 dp) y con la proporción de la versión en círculo.
s=0.64; o=256*(1-s)
small=f'<g transform="translate({o},{o}) scale({s})">%s</g>'
render('android-icon-foreground.png', small % mark('#fff'))
# Android solo usa el canal alfa en el ícono temático (13+) y en el de notificaciones.
render('android-icon-monochrome.png', small % mark('#fff','#fff'))
render('notification-icon.png', mark('#fff','#fff'), box=CROP)
Image.open(OUT+'notification-icon.png').resize((96,96),Image.LANCZOS).save(OUT+'notification-icon.png')
os.remove('r.html')
