import type { ComponentProps } from 'react';
import Animated from 'react-native-reanimated';
import { t } from '@/app/shared/i18n';
import { useBump } from '@/app/shared/presentation/components/amount-text';
import { AppText } from '@/app/shared/presentation/components/primitives';
import { formatMoney } from '@/app/shared/presentation/format/format';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { DOTS } from './hidden-amounts';

/** Un monto con los céntimos más suaves o, si está oculto, puntos. Al cambiar sube a su sitio. */
export const Money = ({
  cents,
  hidden,
  variant = 'heading',
  size,
  color,
  soft,
}: {
  cents: number;
  hidden: boolean;
  variant?: ComponentProps<typeof AppText>['variant'];
  /** Tamaño fijo, para la cifra que ya se calculó para caber. */
  size?: number;
  color?: string;
  /** Color de los céntimos. */
  soft?: string;
}) => {
  const c = useTheme();
  const text = hidden ? DOTS : formatMoney(cents);
  const bump = useBump(text);
  const dot = hidden ? text.length : text.lastIndexOf('.');
  const fixed = size !== undefined && { fontSize: size, lineHeight: Math.round(size * 1.25), letterSpacing: -size * 0.025 };
  return (
    <Animated.View style={bump}>
      <AppText
        variant={variant}
        money
        color={color ?? c.text}
        numberOfLines={1}
        adjustsFontSizeToFit={size === undefined}
        maxFontSizeMultiplier={size === undefined ? 1.4 : 1}
        accessibilityLabel={hidden ? t('Monto oculto') : text}
        style={fixed}
      >
        {text.slice(0, dot)}
        {!hidden && (
          <AppText variant={variant} money color={soft ?? c.textMuted} style={fixed}>
            {text.slice(dot)}
          </AppText>
        )}
      </AppText>
    </Animated.View>
  );
};
