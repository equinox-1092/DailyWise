import { StyleSheet, View } from 'react-native';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { AppText, Card, Icon, Press, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { type Prefs, setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { palettes, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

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
      {/* Sobre la muestra y no junto al nombre: ahí, con letra grande, lo cortaba. */}
      {selected && (
        <View style={[s.check, { backgroundColor: c.surface }]}>
          <Icon name="check-circle" size={20} color={c.primary} />
        </View>
      )}
      <AppText variant="label" numberOfLines={1} adjustsFontSizeToFit color={selected ? c.primary : c.text} style={{ textAlign: 'center' }}>
        {label}
      </AppText>
    </Press>
  );
};

/** Tema, movimiento y tamaño de texto. Se aplican al tocarlos: la propia pantalla es la muestra. */
export const AppearanceScreen = () => {
  const { theme, reduceMotion, textSize } = usePrefs();

  return (
    <Screen header={<BackHeader title={t('Apariencia')} />} edges={['top', 'bottom']}>
      <AppText variant="heading" accessibilityRole="header">
        {t('Tema')}
      </AppText>
      <Row gap={space.md} style={{ alignItems: 'stretch' }}>
        {THEMES.map((x) => (
          <ThemeCard key={x.value} theme={x.value} label={t(x.label)} selected={theme === x.value} onPress={() => setPrefs({ theme: x.value })} />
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
          value={textSize}
          onChange={(size) => setPrefs({ textSize: size })}
        />
      </Card>
      <Card>
        <ToggleRow
          flush
          icon="motion-outline"
          title={t('Reducir animaciones')}
          detail={t('Cambia los movimientos por fundidos')}
          value={reduceMotion}
          onChange={(on) => setPrefs({ reduceMotion: on })}
        />
      </Card>
    </Screen>
  );
};

const PREVIEW_HEIGHT = 112;
const s = StyleSheet.create({
  option: { flex: 1, borderWidth: 2, borderRadius: radius.lg, padding: space.sm, gap: space.sm, minHeight: 48 },
  frame: { borderRadius: radius.sm, overflow: 'hidden' },
  check: { position: 'absolute', top: space.xs, right: space.xs, borderRadius: radius.pill },
  half: { flex: 1, overflow: 'hidden' },
  preview: { height: PREVIEW_HEIGHT, padding: space.sm, gap: 6 },
  card: { borderRadius: 6, borderWidth: 1, padding: 6, gap: 6 },
  line: { height: 4, borderRadius: 2, opacity: 0.7 },
  amount: { height: 10, width: '75%', borderRadius: 3 },
  button: { height: 14, borderRadius: 4 },
});
