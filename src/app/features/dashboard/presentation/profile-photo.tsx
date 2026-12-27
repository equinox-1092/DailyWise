import { type ReactNode, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Icon, Press } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

const PREVIEW = 120;

/** La foto de la cuenta en un círculo o, si no tiene (o el archivo ya no está), `children`. */
const Face = ({ uri, size, background, children }: { uri: string | null; size: number; background: string; children: ReactNode }) => {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <View style={[s.face, { width: size, height: size, backgroundColor: background }]}>
      {uri && broken !== uri ? (
        // `resize`: se decodifica al tamaño en que se ve, no entera.
        <Image source={{ uri }} resizeMethod="resize" fadeDuration={0} onError={() => setBroken(uri)} style={{ width: size, height: size }} />
      ) : (
        children
      )}
    </View>
  );
};

/** Círculo de la cuenta en Inicio y Perfil. Se toca para poner, cambiar o quitar la foto. */
export const ProfilePhoto = ({
  size,
  background,
  badge,
  children,
}: {
  size: number;
  background: string;
  /** Lleva una cámara pequeña: aquí es donde se busca cómo cambiarla. */
  badge?: boolean;
  /** Lo que se ve sin foto. */
  children: ReactNode;
}) => {
  const c = useTheme();
  const userId = useUserId();
  const { profilePhotos } = useContainer();
  const showToast = useAppStore((st) => st.showToast);
  const name = usePrefs((p) => p.photo[userId]);
  const uri = name ? profilePhotos.uri(name) : null;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = (next: string | null) => {
    const { [userId]: _old, ...others } = usePrefs.getState().photo;
    const photo = next === null ? others : { ...others, [userId]: next };
    setPrefs({ photo });
    profilePhotos.keepOnly(new Set(Object.values(photo)));
    setOpen(false);
    showToast({ message: next === null ? t('Foto quitada') : t('Foto guardada') });
  };
  const pick = async (from: 'camara' | 'galeria') => {
    setBusy(true);
    setError(null);
    try {
      const picked = await profilePhotos.pick(from);
      if (picked) save(picked);
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  };

  return (
    <>
      <Press
        accessibilityLabel={name ? t('Cambiar tu foto') : t('Poner tu foto')}
        onPress={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Face uri={uri} size={size} background={background}>
          {children}
        </Face>
        {badge && (
          <View style={[s.badge, { backgroundColor: c.primary, borderColor: c.bg }]}>
            <Icon name="camera" size={12} color={c.onPrimary} />
          </View>
        )}
      </Press>
      <Sheet visible={open} onClose={() => !busy && setOpen(false)} title={t('Tu foto')}>
        <View style={{ alignItems: 'center', gap: space.md }}>
          <Face uri={uri} size={PREVIEW} background={c.surfaceAlt}>
            <Icon name="account-outline" size={56} color={c.textMuted} />
          </Face>
          <AppText variant="note" muted style={{ textAlign: 'center' }}>
            {t('Se guarda solo en este teléfono y no va en el respaldo')}
          </AppText>
        </View>
        <ErrorText text={error} />
        <Button label={t('Elegir de la galería')} icon="image-outline" loading={busy} onPress={() => void pick('galeria')} />
        <Button label={t('Tomar foto')} icon="camera-outline" kind="neutral" disabled={busy} onPress={() => void pick('camara')} />
        {name && <Button label={t('Quitar la foto')} kind="dangerGhost" disabled={busy} onPress={() => save(null)} />}
      </Sheet>
    </>
  );
};

const s = StyleSheet.create({
  face: { borderRadius: radius.pill, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
