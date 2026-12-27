import { StyleSheet, View } from 'react-native';
import { msg, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { DayRing } from '@/app/shared/presentation/components/day-ring';
import { ToggleRow } from '@/app/shared/presentation/components/controls';
import { AppText, Icon, ListGroup, Press, Row, Screen } from '@/app/shared/presentation/components/primitives';
import { SegmentedControl } from '@/app/shared/presentation/components/segmented-control';
import { type Prefs, setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { palettes, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

type Theme = Prefs['theme'];
const THEMES: { value: Theme; label: string }[] = [
  { value: 'claro', label: msg('Claro') },
  { value: 'oscuro', label: msg('Oscuro') },
  { value: 'sistema', label: msg('Sistema') },
];

/** El aro de Inicio en pequeño, con los colores reales de cada tema. */
const ThemeCard = ({ theme, label, selected, onPress }: { theme: Theme; label: string; selected: boolean; onPress: () => void }) => {
  const c = useTheme();
  const p = theme === 'sistema' ? c : palettes[theme === 'oscuro' ? 'dark' : 'light'];
  return (
    <Press
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[s.option, { backgroundColor: c.surface, borderColor: selected ? c.primary : 'transparent', boxShadow: c.cardShadow }]}
    >
      <View style={[s.preview, { backgroundColor: theme === 'sistema' ? c.surfaceAlt : p.bg }]}>
        <DayRing size={76} ratio={0.78} ticks={30} tick={7} thickness={0.26} color={p.primary} track={p.track}>
          <AppText variant="heading" money color={p.text} maxFontSizeMultiplier={1}>
            62
          </AppText>
        </DayRing>
      </View>
      <Row gap={space.xs} style={{ justifyContent: 'center' }}>
        {selected && <Icon name="check-circle" size={16} color={c.primary} />}
        <AppText variant="label" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>
          {label}
        </AppText>
      </Row>
    </Press>
  );
};

/** Tema, movimiento y tamaño de texto. Se aplican al tocarlos: la propia pantalla es la muestra. */
export const AppearanceScreen = () => {
  const { theme, reduceMotion, textSize } = usePrefs();

  return (
    <Screen header={<BackHeader title={t('Apariencia')} />} edges={['top', 'bottom']}>
      <Row style={{ alignItems: 'stretch' }}>
        {THEMES.map((x) => (
          <ThemeCard key={x.value} theme={x.value} label={t(x.label)} selected={theme === x.value} onPress={() => setPrefs({ theme: x.value })} />
        ))}
      </Row>
      <AppText variant="note" muted style={{ textAlign: 'center' }}>
        {t('Sistema usa el modo de tu teléfono')}
      </AppText>
      <View style={{ gap: space.md, paddingTop: space.sm }}>
        <AppText variant="heading" accessibilityRole="header">
          {t('Tamaño del texto')}
        </AppText>
        <SegmentedControl
          options={[
            { value: 'normal', label: t('Normal') },
            { value: 'grande', label: t('Grande') },
          ]}
          value={textSize}
          onChange={(size) => setPrefs({ textSize: size })}
        />
      </View>
      <ListGroup>
        <ToggleRow icon="motion-outline" title={t('Reducir animaciones')} value={reduceMotion} onChange={(on) => setPrefs({ reduceMotion: on })} />
      </ListGroup>
    </Screen>
  );
};

const s = StyleSheet.create({
  option: { flex: 1, borderWidth: 2, borderRadius: radius.lg, padding: space.sm + 2, gap: space.md, minHeight: 48 },
  preview: { height: 132, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
