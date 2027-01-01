import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Category } from '@/app/features/categories/domain/category';
import { AppText, Icon, Press } from '@/app/shared/presentation/components/primitives';
import { solidIcon } from '@/app/shared/presentation/components/solid-icon';
import { font, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';
import { categoryLabel } from './category-label';

const DISC = 56;
/** Lo mínimo para que "Transporte" quepa entero. */
const SLOT = 77;
const EDGE = space.page - space.sm;

/** Categorías como los accesos de Inicio: círculo y nombre, todas a un toque. Se deslizan de lado, de borde a borde de la pantalla. */
export const CategoryDiscs = ({ categories, value, onChange }: { categories: readonly Category[]; value: number | null; onChange: (id: number) => void }) => {
  const c = useTheme();
  const room = useWindowDimensions().width - EDGE;
  // Siempre asoma media: se entiende que hay más hacia el lado.
  const slot = room / (Math.max(3, Math.floor(room / SLOT - 0.5)) + 0.5);
  // La que se propone al abrir va primero; después nada cambia de sitio.
  const [first] = useState(value);
  const order = [...categories].sort((a, b) => Number(b.id === first) - Number(a.id === first));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup" style={s.strip} contentContainerStyle={{ paddingHorizontal: EDGE }}>
      {order.map((x) => {
        const on = x.id === value;
        return (
          <Press key={x.id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={categoryLabel(x.name)} onPress={() => onChange(x.id)} style={[s.item, { width: slot }]}>
            <View style={[s.disc, { backgroundColor: on ? c.primary : c.surfaceAlt }]}>
              <Icon name={on ? solidIcon(x.icon) : x.icon} size={26} color={on ? c.onPrimary : c.text} />
            </View>
            <AppText variant="caption" numberOfLines={1} maxFontSizeMultiplier={1.15} color={on ? c.text : c.textMuted} style={[{ maxWidth: slot - space.xs }, on && { fontFamily: font.semibold }]}>
              {categoryLabel(x.name)}
            </AppText>
          </Press>
        );
      })}
    </ScrollView>
  );
};

const s = StyleSheet.create({
  strip: { flexGrow: 0, marginHorizontal: -space.page, marginBottom: space.xs },
  item: { alignItems: 'center', gap: space.xs + 2 },
  disc: { width: DISC, height: DISC, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
