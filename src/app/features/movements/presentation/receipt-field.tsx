import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useContainer } from '@/app/main/session/container-context';
import { t } from '@/app/shared/i18n';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { AppText, Button, Icon, IconButton, RowMark } from '@/app/shared/presentation/components/primitives';
import { describeError } from '@/app/shared/presentation/format/error-messages';
import { radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Foto del recibo en una fila: tomarla, elegirla, verla y quitarla. */
export const ReceiptField = ({ name, onChange }: { name: string | null; onChange: (name: string | null) => void }) => {
  const c = useTheme();
  const { receipts } = useContainer();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);

  const shown = name !== null && missing !== name;
  const ask = () => {
    setError(null);
    setOpen(true);
  };
  const pick = async (from: 'camara' | 'galeria') => {
    setBusy(true);
    setError(null);
    try {
      const picked = await receipts.pick(from);
      if (picked) {
        onChange(picked.name);
        setOpen(false);
      }
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  };

  return (
    <>
      {/* Toda la fila responde: sin foto, pregunta de dónde sacarla; con foto, la abre. La papelera va aparte, para que TalkBack la alcance. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: name === null ? 0 : space.xs }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shown ? t('Ver la foto del recibo') : t('Agregar foto del recibo')}
          onPress={shown ? () => setViewing(true) : ask}
          style={({ pressed }) => [s.row, pressed && { backgroundColor: c.surfaceAlt }]}
        >
          {shown ? (
            // `resize`: se decodifica al tamaño de la miniatura, no entera.
            <Image source={{ uri: receipts.uri(name) }} resizeMethod="resize" onError={() => setMissing(name)} style={[s.thumb, { backgroundColor: c.surfaceAlt }]} />
          ) : (
            <RowMark icon="receipt-text-outline" on={false} />
          )}
          <View style={{ flex: 1 }}>
            <AppText variant="row">{t('Foto del recibo')}</AppText>
            {name !== null && !shown && (
              <AppText variant="note" muted>
                {t('La foto ya no está en este teléfono')}
              </AppText>
            )}
          </View>
          {name === null && <Icon name="chevron-right" size={20} color={c.textMuted} />}
        </Pressable>
        {name !== null && <IconButton icon="trash-can-outline" label={t('Quitar la foto')} color={c.bad} onPress={() => onChange(null)} />}
      </View>
      <Sheet visible={open} onClose={() => !busy && setOpen(false)} title={t('Foto del recibo')}>
        <ErrorText text={error} />
        <Button label={t('Tomar foto')} icon="camera-outline" loading={busy} onPress={() => void pick('camara')} />
        <Button label={t('Elegir de la galería')} icon="image-outline" kind="neutral" disabled={busy} onPress={() => void pick('galeria')} />
      </Sheet>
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

const s = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingLeft: space.lg, paddingRight: space.lg, paddingVertical: space.sm },
  // Del ancho de los círculos de las otras filas: los textos siguen alineados.
  thumb: { width: 40, height: 40, borderRadius: radius.sm },
});
