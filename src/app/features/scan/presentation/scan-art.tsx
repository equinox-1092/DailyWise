import { type ReactNode, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming, ZoomIn } from 'react-native-reanimated';
import type { Mark, ReceiptData } from '@/app/features/scan/domain/receipt-parser';
import { t } from '@/app/shared/i18n';
import { AppText } from '@/app/shared/presentation/components/primitives';
import { formatDate } from '@/app/shared/presentation/format/format';
import { useReduceMotion } from '@/app/shared/presentation/prefs';
import { easeOut, font, motion, radius, space, useTheme } from '@/app/shared/presentation/theme/tokens';

/** Colores de un papel de verdad: iguales con el tema claro y el oscuro. */
const PAPER = { bg: '#FBF9F4', text: '#2B2A27', soft: '#55524C' } as const;
const SWEEP_MS = 1400;

/** Las cuatro esquinas del visor. Se cierran sobre lo que hay dentro al aparecer. */
export const Viewfinder = ({ width, height, children }: { width: number; height: number; children: ReactNode }) => {
  const c = useTheme();
  const edge = { borderColor: c.sceneLight };
  return (
    <Animated.View entering={ZoomIn.duration(420).easing(easeOut).withInitialValues({ transform: [{ scale: 1.08 }] })} style={[s.frame, { width, height }]}>
      {children}
      <View pointerEvents="none" style={[s.corner, s.topLeft, edge]} />
      <View pointerEvents="none" style={[s.corner, s.topRight, edge]} />
      <View pointerEvents="none" style={[s.corner, s.bottomLeft, edge]} />
      <View pointerEvents="none" style={[s.corner, s.bottomRight, edge]} />
    </Animated.View>
  );
};

/** Boleta de ejemplo: enseña qué se puede escanear. */
export const SamplePaper = ({ width, today }: { width: number; today: string }) => {
  const line = (name: string, value: string, strong?: boolean) => (
    <View style={s.line}>
      <AppText variant="note" color={PAPER.text} style={strong && { fontFamily: font.semibold }}>
        {name}
      </AppText>
      <AppText variant="note" money color={PAPER.text} style={strong && { fontFamily: font.semibold }}>
        {value}
      </AppText>
    </View>
  );
  return (
    <View style={[s.paper, { width }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AppText variant="heading" color={PAPER.text} style={{ textAlign: 'center' }}>
        {t('Restaurante')}
      </AppText>
      <AppText variant="caption" money color={PAPER.soft} style={{ textAlign: 'center' }}>
        {formatDate(today)}
      </AppText>
      <View style={s.lines}>
        {line('Subtotal', '11.86')}
        {line('IGV', '2.14')}
      </View>
      {line('Total', 'S/ 14.00', true)}
    </View>
  );
};

/** Luz que baja por la foto mientras se lee. Con animaciones reducidas no aparece. */
const Sweep = ({ height }: { height: number }) => {
  const c = useTheme();
  const y = useSharedValue(0);
  useEffect(() => {
    y.set(withRepeat(withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.quad) }), -1, true));
  }, [y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() * height }] }));
  return <Animated.View pointerEvents="none" style={[s.sweep, { backgroundColor: c.sceneLight, boxShadow: `0 0 18px 4px ${c.sceneLight}` }, style]} />;
};

/** La foto entera dentro del visor, con los datos encontrados marcados encima. */
export const ReceiptPhoto = ({ uri, width, height, marks, reading }: { uri: string; width: number; height: number; marks?: ReceiptData['marks']; reading?: boolean }) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const [ratio, setRatio] = useState<number | null>(null);
  // El tamaño con el que cabe entera: las marcas se miden sobre ella, no sobre el visor.
  const w = ratio === null ? width : Math.min(width, height * ratio);
  const h = ratio === null ? height : w / ratio;
  const found = [marks?.place, marks?.date, marks?.amount].filter((m): m is Mark => m !== undefined);
  return (
    <View style={{ width: w, height: h, borderRadius: radius.sm, overflow: 'hidden' }}>
      <Image
        source={{ uri }}
        resizeMode="contain"
        resizeMethod="resize"
        accessibilityLabel={t('Tu foto')}
        onLoad={(e) => setRatio(e.nativeEvent.source.width / e.nativeEvent.source.height)}
        style={StyleSheet.absoluteFill}
      />
      {ratio !== null &&
        found.map((m, i) => (
          <Animated.View
            key={i}
            pointerEvents="none"
            entering={FadeIn.duration(motion.base).delay(i * 110)}
            style={[s.mark, { backgroundColor: `${c.sceneLight}66`, left: m.x * w - 3, top: m.y * h - 2, width: m.width * w + 6, height: m.height * h + 4 }]}
          />
        ))}
      {reading && !reduce && <Sweep height={h} />}
    </View>
  );
};

const CORNER = 28;
const s = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center', padding: space.lg },
  corner: { position: 'absolute', width: CORNER, height: CORNER },
  topLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: radius.md },
  topRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: radius.md },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: radius.md },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: radius.md },
  paper: { backgroundColor: PAPER.bg, paddingHorizontal: space.page, paddingVertical: space.xl, boxShadow: '0 14px 28px rgba(0,0,0,0.32)' },
  lines: { borderTopWidth: 1, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: PAPER.soft, paddingVertical: space.sm, marginVertical: space.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  sweep: { position: 'absolute', left: 0, right: 0, top: 0, height: 3, borderRadius: 2 },
  mark: { position: 'absolute', borderRadius: 4 },
});
