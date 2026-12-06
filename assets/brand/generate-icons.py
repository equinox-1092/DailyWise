"""
Genera los PNG de marca a partir del símbolo vectorial (las mismas formas que
src/app/shared/presentation/components/brand-mark.tsx). Usa Chrome sin ventana y Pillow.
Uso: python assets/brand/generate-icons.py   (escribe en assets/images/)
Tras cambiarlos: npx expo prebuild --clean --platform android
"""
import subprocess, os, sys
from PIL import Image
os.chdir(os.path.dirname(os.path.abspath(__file__)))
OUT='../images/'
CH=r"C:\Program Files\Google\Chrome\Application\chrome.exe"
T='#0F766E'; F='#F59E0B'
D='<path d="M119,116 Q119,104 131,104 L252,104 C350,104 426,174 426,258 C426,342 350,412 252,412 L131,412 Q119,412 119,400 Z" fill="#fff"/>'
G=f'''<g stroke="{T}" stroke-width="14" stroke-linejoin="round" stroke-linecap="round">
<path d="M178,302 C154,258 172,208 216,180 C246,160 254,134 242,108 C292,132 318,182 306,230 C322,220 334,206 340,190 C364,228 356,276 326,302 Z" fill="#fff"/>
<path d="M194,302 C182,262 200,224 238,202 C262,188 272,168 270,142 C298,178 304,226 290,262 C284,280 284,292 288,302 Z" fill="{F}" stroke="none"/>
<path d="M288,300 C280,272 292,244 306,232" fill="none"/>
<path d="M168,300 L168,356 C168,384 204,396 253,396 C302,396 338,384 338,356 L338,300 Z" fill="#fff"/>
<ellipse cx="253" cy="300" rx="85" ry="17" fill="#fff"/>
<path d="M168,338 C196,356 310,356 338,338" fill="none"/>
<path d="M172,316 C158,336 154,372 156,406" fill="none"/></g>'''
def render(name, inner, size=1024):
    html=f'<html><body style="margin:0;background:transparent"><svg width="{size}" height="{size}" viewBox="0 0 512 512">{inner}</svg></body></html>'
    open('r.html','w').write(html)
    out=os.path.abspath(name)
    subprocess.run([CH,'--headless=new','--disable-gpu','--hide-scrollbars','--default-background-color=00000000',f'--screenshot={out}',f'--window-size={size},{size}','file:///'+os.path.abspath('r.html').replace(os.sep,'/')],capture_output=True)
    return out
render(OUT+'icon.png', f'<rect width="512" height="512" fill="{T}"/>{D}{G}')
render(OUT+'splash-icon.png', f'<rect width="512" height="512" rx="112" fill="{T}"/>{D}{G}')
s=0.64; tx=256-272.5*s; ty=256-258*s
render(OUT+'android-icon-foreground.png', f'<g transform="translate({tx},{ty}) scale({s})">{D}{G}</g>')
# Monocromo temático (Android 13+): solo alfa; lo blanco y naranja queda, el verde azulado se vuelve hueco.
im=Image.open(OUT+'android-icon-foreground.png').convert('RGBA')
px=im.load(); w,h=im.size
mono=Image.new('RGBA',(w,h),(0,0,0,0)); mp=mono.load()
for y in range(h):
    for x in range(w):
        r,g,b,a=px[x,y]
        if a==0: continue
        teal = g>r+25 and b>r+15
        if not teal: mp[x,y]=(255,255,255,a)
mono.save(OUT+'android-icon-monochrome.png')
for f in [OUT+n for n in ['icon.png','splash-icon.png','android-icon-foreground.png','android-icon-monochrome.png']]:
    i=Image.open(f); print(f,i.size,i.mode,i.getpixel((2,2)))
os.remove('r.html')
