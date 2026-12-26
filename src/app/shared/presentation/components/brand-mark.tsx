import Svg, { Path } from 'react-native-svg';
import { FLAME, HOLE, OUTER } from '@/app/shared/presentation/theme/brand-shape';
import { brand } from '@/app/shared/presentation/theme/tokens';

/** D con la llama dentro, sin placa: para cabeceras. */
export const BrandLogo = ({ size, color }: { size: number; color: string }) => (
  <Svg width={size} height={size} viewBox="96 96 320 320" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Path d={`${OUTER} ${HOLE}`} fill={color} fillRule="evenodd" />
    <Path d={FLAME} fill={brand.flame} />
  </Svg>
);
