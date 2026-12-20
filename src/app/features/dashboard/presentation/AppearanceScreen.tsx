import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { AppText, Card, Icon, Press, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SaveButton } from '@/app/shared/presentation/components/save-button';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { LARGE_TEXT, type Prefs, setPrefs, usePrefs, useTextScale } from '@/app/shared/presentation/prefs';
import { palettes, radius, space, type as typeScale, useTheme } from '@/app/shared/presentation/theme/tokens';

type Theme = Prefs['theme'];
const THEMES: { value: Theme; label: string }[] = [
  { value: 'claro', label: msg('Claro') },
  { value: 'oscuro', label: msg('Oscuro') },
  { value: 'sistema', label: msg('Sistema') },
];

/** Miniatura de Inicio con los colores reales de cada tema. */
const Preview = ({ dark, half }: { dark: boolean; half?: 'left' | 'right' }) => {
  const p = palettes[dark ? 'dark' : 'light'];
  return (
    <View style={[s.preview, { backgroundColor: p.bg }, half && { position: 'absolute', top: 0, bottom: 0, width: '200%', [half]: 0 }]}>
      <View style={[s.card, { backgroundColor: p.surface, borderColor: p.cardBorder }]}>
        <View style={[s.line, { width: '50%', backgroundColor: p.textMuted }]} />
        <View style={[s.amount, { backgroundColor: p.text }]} />
        <View style={[s.button, { backgroundColor: p.primary }]} />
      </View>
      <View style={[s.card, { backgroundColor: p.surface, borderColor: p.cardBorder }]}>
        <View style={[s.line, { width: '70%', backgroundColor: p.textMuted }]} />
      </View>
    </View>
  );
};

const ThemeCard = ({ theme, label, selected, onPress }: { theme: Theme; label: string; selected: boolean; onPress: () => void }) => {
  const c = useTheme();
  return (
    <Press
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[s.option, { backgroundColor: c.surface, borderColor: selected ? c.primary : c.border }]}
    >
      <View style={s.frame}>
        {theme === 'sistema' ? (
          <View style={{ flexDirection: 'row', height: PREVIEW_HEIGHT }}>
            <View style={s.half}>
              <Preview dark={false} half="left" />
            </View>
            <View style={s.half}>
              <Preview dark half="right" />
            </View>
          </View>
        ) : (
          <Preview dark={theme === 'oscuro'} />
        )}
      </View>
      <Row gap={space.xs} style={{ justifyContent: 'center' }}>
        {selected && <Icon name="check-circle" size={16} color={c.primary} />}
        <AppText variant="label" numberOfLines={1} color={selected ? c.primary : c.text}>
          {label}
        </AppText>
      </Row>
    </Press>
  );
};

/** Tema, movimiento y tamaño de texto. Se ve la muestra y se aplica al guardar. */
export const AppearanceScreen = () => {
  const c = useTheme();
  const saved = usePrefs();
  const scale = useTextScale();
  const [draft, setDraft] = useState({ theme: saved.theme, reduceMotion: saved.reduceMotion, textSize: saved.textSize });
  const changed = draft.theme !== saved.theme || draft.reduceMotion !== saved.reduceMotion || draft.textSize !== saved.textSize;
  // AppText ya aplica el tamaño guardado: aquí se corrige para mostrar el elegido.
  const sample = (size: number) => Math.round((size * (draft.textSize === 'grande' ? LARGE_TEXT : 1)) / scale);

  return (
    <Screen
      header={<BackHeader title={t('Apariencia')} />}
      edges={['top', 'bottom']}
      footer={
        <SaveButton label={changed ? t('Guardar cambios') : t('Sin cambios')} savedLabel={t('Cambios guardados')} icon="check" disabled={!changed} save={async () => setPrefs(draft)} />
      }
    >
      <AppText variant="heading" accessibilityRole="header">
        {t('Tema')}
      </AppText>
      <Row gap={space.md} style={{ alignItems: 'stretch' }}>
        {THEMES.map((x) => (
          <ThemeCard key={x.value} theme={x.value} label={t(x.label)} selected={draft.theme === x.value} onPress={() => setDraft({ ...draft, theme: x.value })} />
        ))}
      </Row>
      <AppText variant="caption" muted>
        {t('Sistema usa el modo de tu teléfono.')}
      </AppText>
      <Card>
        <AppText variant="heading">{t('Tamaño de texto')}</AppText>
        <SegmentedControl
          options={[
            { value: 'normal', label: t('Normal') },
            { value: 'grande', label: t('Grande') },
          ]}
          value={draft.textSize}
          onChange={(textSize) => setDraft({ ...draft, textSize })}
        />
        <View style={{ backgroundColor: c.surfaceAlt, borderRadius: radius.md, padding: space.lg }}>
          <AppText muted style={{ fontSize: sample(typeScale.body.fontSize), lineHeight: sample(typeScale.body.lineHeight) }}>
            {t('Disponible hoy')}
          </AppText>
          <AppText variant="headline" money style={{ fontSize: sample(typeScale.headline.fontSize), lineHeight: sample(typeScale.headline.lineHeight) }}>
            {formatMoney(4_500)}
          </AppText>
        </View>
      </Card>
      <Card>
        <ToggleRow
          flush
          icon="motion-outline"
          title={t('Reducir animaciones')}
          detail={t('Cambia los movimientos por fundidos')}
          value={draft.reduceMotion}
          onChange={(reduceMotion) => setDraft({ ...draft, reduceMotion })}
        />
      </Card>
    </Screen>
  );
};

const PREVIEW_HEIGHT = 112;
const s = StyleSheet.create({
  option: { flex: 1, borderWidth: 2, borderRadius: radius.lg, padding: space.sm, gap: space.sm, minHeight: 48 },
  frame: { borderRadius: radius.sm, overflow: 'hidden' },
  half: { flex: 1, overflow: 'hidden' },
  preview: { height: PREVIEW_HEIGHT, padding: space.sm, gap: 6 },
  card: { borderRadius: 6, borderWidth: 1, padding: 6, gap: 6 },
  line: { height: 4, borderRadius: 2, opacity: 0.7 },
  amount: { height: 10, width: '75%', borderRadius: 3 },
  button: { height: 14, borderRadius: 4 },
});
