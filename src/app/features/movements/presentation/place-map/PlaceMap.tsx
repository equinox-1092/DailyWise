import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, StyleSheet, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { DESCRIPTION_MAX, type GeoPoint } from '@/app/features/movements/domain/movement';
import { useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { getLang, t } from '@/app/shared/i18n';
import { CloseHeader } from '@/app/shared/presentation/components/BackHeader';
import { LoadError } from '@/app/shared/presentation/components/feedback';
import { TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button } from '@/app/shared/presentation/components/primitives';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { mapColors } from './map-colors';
import { parseMapMessage, type PickedPlace } from './picked-place';

/** Centro de Lima: donde se abre la primera vez. */
const LIMA = { lat: -12.0464, lng: -77.0428 };
const CITY_ZOOM = 12;
const STREET_ZOOM = 16;
/** Sin respuesta en este tiempo, no hay internet o es muy lento. */
const TIMEOUT_MS = 15_000;
/** La página no tiene dirección propia; con esta, el navegador la trata como segura. */
const BASE_URL = 'https://localhost/';

/** El mapa pesa más de 1 MB: se carga al abrirlo y no al iniciar la app. */
const mapPage = () => (require('./map-page.json') as { html: string }).html;

/**
 * El mapa a pantalla completa. Se toca un local, o cualquier punto, y abajo se abre su tarjeta. Es lo único de la app que usa
 * internet: pide a OpenFreeMap la zona que se mira, y nada del gasto sale del teléfono.
 */
export const PlaceMap = ({ name, at, receipt, onPick, onClose }: { name: string; at: GeoPoint | null; receipt?: string | null; onPick: (name: string, at: GeoPoint) => void; onClose: () => void }) => {
  const c = useTheme();
  const scheme = useColorScheme();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const userId = useUserId();
  const { movements, receipts } = useContainer();
  const [opening, setOpening] = useState<{ start: GeoPoint & { zoom: number }; photo: string | null } | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [place, setPlace] = useState<PickedPlace | null>(at && { name, street: '', at });

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [last, photo] = await Promise.all([at ?? movements.lastPlaceAt(userId).catch(() => null), receipt ? receipts.read(receipt).catch(() => null) : null]);
      if (!alive) return;
      setOpening({
        start: last ? { ...last, zoom: STREET_ZOOM } : { ...LIMA, zoom: CITY_ZOOM },
        photo: photo && `data:image/${receipt?.endsWith('.webp') ? 'webp' : 'jpeg'};base64,${photo}`,
      });
    };
    void load();
    return () => {
      alive = false;
    };
    // Solo al abrir: elegir otro punto no mueve el mapa desde aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state !== 'loading') return;
    const timer = setTimeout(() => setState('error'), TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [state, attempt]);

  const html = useMemo(() => {
    if (!opening) return null;
    const config = { ...opening, colors: mapColors[scheme === 'dark' ? 'dark' : 'light'], pin: at, texts: { map: t('Mapa. Toca un local o un punto') }, lang: getLang(), reduce };
    // `<` escapado: ningún texto puede cerrar la etiqueta del código.
    return mapPage().replace('/*CONFIG*/null', () => JSON.stringify(config).replace(/</g, '\\u003c'));
  }, [opening, scheme, at, reduce]);

  const receive = (data: string) => {
    const message = parseMapMessage(data);
    if (message?.type === 'place') setPlace(message.place);
    else if (message) setState(message.type);
  };
  const chosen = place?.name.trim() ?? '';

  return (
    <Modal visible animationType={reduce ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <CloseHeader title={t('Elige el lugar')} onClose={onClose} />
        <View style={{ flex: 1 }}>
          {state === 'error' ? (
            <View style={s.center}>
              <LoadError
                text={t('No se pudo cargar el mapa. Necesita internet. También puedes escribir el lugar.')}
                onRetry={() => {
                  setState('loading');
                  setAttempt((n) => n + 1);
                }}
              />
            </View>
          ) : (
            html && (
              <WebView
                key={attempt}
                source={{ html, baseUrl: BASE_URL }}
                originWhitelist={['*']}
                // Solo se queda en la página del mapa: los créditos se abren en el navegador.
                onShouldStartLoadWithRequest={({ url }) => {
                  if (url === BASE_URL || url.startsWith('about:')) return true;
                  if (url.startsWith('https://')) void Linking.openURL(url).catch(() => undefined);
                  return false;
                }}
                setSupportMultipleWindows={false}
                allowFileAccess={false}
                overScrollMode="never"
                onError={() => setState('error')}
                onRenderProcessGone={() => setState('error')}
                onMessage={(e) => receive(e.nativeEvent.data)}
                style={{ backgroundColor: mapColors[scheme === 'dark' ? 'dark' : 'light'].land }}
              />
            )
          )}
          {state === 'loading' && (
            <View pointerEvents="none" style={s.center}>
              <AppText muted accessibilityLiveRegion="polite">
                {t('Cargando el mapa')}
              </AppText>
            </View>
          )}
        </View>
        {state !== 'error' && (
          <View accessibilityLiveRegion="polite" style={[s.card, { backgroundColor: c.sheet, paddingBottom: insets.bottom + space.lg, boxShadow: c.floatShadow }]}>
            {place ? (
              <>
                <View>
                  <TextField label={t('Lugar')} placeholder={t('¿Cómo se llama?')} value={place.name} onChangeText={(text) => setPlace({ ...place, name: text })} maxLength={DESCRIPTION_MAX} />
                  {place.street !== '' && (
                    <AppText variant="note" muted style={{ marginTop: space.xs }}>
                      {t('Cerca de {street}', { street: place.street })}
                    </AppText>
                  )}
                </View>
                <Button label={t('Usar este lugar')} icon="check" disabled={chosen === '' && place.street === ''} onPress={() => onPick((chosen || place.street).slice(0, DESCRIPTION_MAX), place.at)} />
              </>
            ) : (
              <View>
                <AppText variant="row">{t('Toca un local o un punto del mapa')}</AppText>
                <AppText variant="note" muted>
                  {t('El mapa usa internet. Tus gastos no salen del teléfono')}
                </AppText>
              </View>
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
};

const s = StyleSheet.create({
  center: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', padding: space.page },
  card: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: space.page, paddingTop: space.lg, gap: space.md },
});
