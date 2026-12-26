import { useState } from 'react';
import { Image, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { AppText, Button, IconButton, Press, Row } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Foto del recibo: tomarla, elegirla, verla y quitarla. */
export const ReceiptField = ({ name, onChange }: { name: string | null; onChange: (name: string | null) => void }) => {
  const c = useTheme();
  const { receipts } = useContainer();
  const showToast = useAppStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);

  const pick = async (from: 'camara' | 'galeria') => {
    setBusy(true);
    try {
      const picked = await receipts.pick(from);
      if (picked) onChange(picked);
    } catch (e) {
      showToast({ message: describeError(e), tone: 'bad' });
    }
    setBusy(false);
  };

  return (
    <>
      <AppText variant="label">{t('Foto del recibo (opcional)')}</AppText>
      {name === null ? (
        <Row>
          <Button label={t('Tomar foto')} icon="camera-outline" kind="secondary" disabled={busy} onPress={() => void pick('camara')} style={{ flex: 1 }} />
          <Button label={t('Elegir foto')} icon="image-outline" kind="secondary" disabled={busy} onPress={() => void pick('galeria')} style={{ flex: 1 }} />
        </Row>
      ) : (
        <Row gap={space.md}>
          {missing === name ? (
            <AppText muted style={{ flex: 1 }}>
              {t('La foto ya no está en este teléfono.')}
            </AppText>
          ) : (
            <>
              <Press accessibilityLabel={t('Ver la foto del recibo')} onPress={() => setViewing(true)}>
                {/* `resize`: se decodifica al tamaño de la miniatura, no entera. */}
                <Image source={{ uri: receipts.uri(name) }} resizeMethod="resize" onError={() => setMissing(name)} style={[s.thumb, { borderColor: c.border, backgroundColor: c.surfaceAlt }]} />
              </Press>
              <AppText muted style={{ flex: 1 }}>
                {t('Toca la foto para verla completa.')}
              </AppText>
            </>
          )}
          <IconButton icon="trash-can-outline" label={t('Quitar la foto')} color={c.bad} onPress={() => onChange(null)} />
        </Row>
      )}
      {name !== null && (
        <Modal visible={viewing} animationType="fade" onRequestClose={() => setViewing(false)} statusBarTranslucent navigationBarTranslucent>
          <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
            <View style={{ alignItems: 'flex-start', paddingHorizontal: space.sm }}>
              <IconButton icon="close" label={t('Cerrar')} onPress={() => setViewing(false)} />
            </View>
            <Image source={{ uri: receipts.uri(name) }} resizeMode="contain" accessibilityLabel={t('Foto del recibo')} style={{ flex: 1 }} />
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
};

const s = StyleSheet.create({ thumb: { width: 72, height: 72, borderRadius: radius.md, borderWidth: 1 } });
