import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { HOLE, OUTER } from '@/app/shared/presentation/theme/brand-shape';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { STREAK } from './celebration';
import { PlayOnce } from './sprite-frames';

const SHAPE = `${OUTER} ${HOLE}`;
const EDGE = 18; // grosor del canto, en unidades del dibujo
const BOX = 320;

/** La D del logo en grande, con canto, y la llama que se enciende dentro una vez. */
export const SceneLogo = ({ size }: { size: number }) => {
  const c = useTheme();
  const k = size / BOX;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="DailyWise" style={{ width: size, height: size + EDGE * k }}>
      <Svg width={size} height={size + EDGE * k} viewBox={`96 96 ${BOX} ${BOX + EDGE}`}>
        {Array.from({ length: EDGE / 2 }, (_, i) => EDGE - i * 2).map((y) => (
          <Path key={y} d={SHAPE} translateY={y} fill={c.sceneEdge} fillRule="evenodd" />
        ))}
        <Path d={SHAPE} fill={c.onScene} fillRule="evenodd" />
      </Svg>
      <View style={{ position: 'absolute', left: 82 * k, top: 24 * k }}>
        <PlayOnce sheet={STREAK} height={214 * k} duration={2000} />
      </View>
    </View>
  );
};
