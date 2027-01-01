import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { type ComponentRef, type ComponentProps, type ReactNode, useEffect, useState, useRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  type TextProps,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  LayoutAnimationConfig,
  type SharedValue,
  SlideInLeft,
  SlideInRight,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/app/shared/i18n';
import { useReduceMotion, useTextScale } from '@/app/shared/presentation/prefs';
import { easeOut, font, layout, motion, type Palette, radius, space, TOUCH, type, useTheme } from '@/app/shared/presentation/theme/tokens';
import { solidIcon } from './solid-icon';

const EDGE = 20;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const Icon = ({ name, size = 22, color }: { name: IconName | string; size?: number; color?: string }) => {
  const c = useTheme();
  return <MaterialCommunityIcons name={name as IconName} size={size} color={color ?? c.text} />;
};

type Variant = keyof typeof type;

/** Estilo de texto con el tamaño elegido en Apariencia. */
export const useTextStyle = (variant: Variant) => {
  const scale = useTextScale();
  const base = type[variant];
  return scale === 1 ? base : { ...base, fontSize: base.fontSize * scale, lineHeight: base.lineHeight * scale, letterSpacing: base.letterSpacing * scale };
};

export const AppText = ({
  variant = 'body',
  muted,
  color,
  money,
  style,
  ...rest
}: TextProps & { variant?: Variant; muted?: boolean; color?: string; money?: boolean }) => {
  const c = useTheme();
  const text = useTextStyle(variant);
  return <Text {...rest} style={[text, { color: color ?? (muted ? c.textMuted : c.text) }, money && styles.tabular, style]} />;
};

/** Superficie que se achica al tocar. Escala en el hilo de UI: responde al tocar y se puede interrumpir. */
export const Press = ({
  children,
  style,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & { children: ReactNode; style?: StyleProp<ViewStyle> }) => {
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const to = (v: number, duration: number) => scale.set(withTiming(v, { duration, easing: easeOut }));
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      onPressIn={(e) => {
        to(motion.pressScale, motion.press);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1, motion.release);
        onPressOut?.(e);
      }}
      style={[style, pressStyle]}
    >
      {children}
    </AnimatedPressable>
  );
};

/**
 * Acción detrás de una fila deslizable. Invisible con la fila en su sitio: las dos tienen la misma curva y,
 * si no, su color asoma como una línea en el borde.
 */
export const SwipeAction = ({
  x,
  side,
  style,
  children,
}: {
  x: SharedValue<number>;
  side: 'left' | 'right';
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) => {
  const visible = useAnimatedStyle(() => ({ opacity: (side === 'left' ? x.get() : -x.get()) > 1 ? 1 : 0 }));
  return <Animated.View style={[style, visible]}>{children}</Animated.View>;
};

/**
 * Cambio de paso dentro de una misma pantalla. El paso nuevo, opaco, se desliza y cubre al anterior, que
 * sigue visible debajo: nunca queda la pantalla vacía ni dos textos encimados. Cada paso tiene su propio
 * desplazamiento y empieza arriba.
 */
const Pager = ({ id, forward, children }: { id: string | number; forward: boolean; children: ReactNode }) => {
  const c = useTheme();
  const reduce = useReduceMotion();
  const entering = reduce ? FadeIn.duration(motion.fast) : (forward ? SlideInRight : SlideInLeft).duration(motion.enter).easing(easeOut);
  return (
    // El primer paso no se anima: ya lo trae la navegación.
    <LayoutAnimationConfig skipEntering>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View key={id} entering={entering} exiting={FadeOut.duration(motion.enter)} style={{ flex: 1, backgroundColor: c.bg }}>
          {children}
        </Animated.View>
      </View>
    </LayoutAnimationConfig>
  );
};

/** Alto que tapan la barra flotante y, si está, el "+": se deja libre al final de cada sección. */
export const useTabBarSpace = (withFab = true) =>
  useSafeAreaInsets().bottom + layout.tabBarGap + layout.tabBar + space.lg + (withFab ? layout.fab + space.lg : 0);

/** Bajo la cabecera, el contenido se disuelve en vez de cortarse. Solo aparece cuando hay algo desplazado (`y`). */
export const ScrollEdge = ({ y }: { y: SharedValue<number> }) => {
  const c = useTheme();
  const visible = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, y.get() / EDGE)) }));
  return <Animated.View pointerEvents="none" style={[styles.edge, { backgroundImage: `linear-gradient(to bottom, ${c.bg} 0%, ${c.bg}00 100%)` }, visible]} />;
};

export const Screen = ({
  children,
  header,
  footer,
  scroll = true,
  fab,
  add,
  page,
  top,
  edges = ['top'],
}: {
  children: ReactNode;
  /** Queda fijo arriba mientras el contenido se desplaza. */
  header?: ReactNode;
  /** Acción principal fija abajo. */
  footer?: ReactNode;
  scroll?: boolean;
  /** Deja sitio para la barra y el botón "+" flotantes; 'bar', solo para la barra. */
  fab?: boolean | 'bar';
  /** Botón "+" flotante, abajo a la derecha, donde llega el pulgar. */
  add?: { label: string; onPress: () => void };
  /** Pantalla por pasos: al cambiar `id` solo cambia el contenido; la cabecera y el pie se quedan. */
  page?: { id: string | number; forward: boolean };
  /** Al cambiar, la pantalla vuelve arriba: lo elegido abajo se muestra ahí. */
  top?: string | number;
  edges?: ('top' | 'bottom')[];
}) => {
  const c = useTheme();
  const bottom = useTabBarSpace(fab !== 'bar' || add !== undefined);
  const overBar = useTabBarSpace(false);
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => y.set(e.contentOffset.y));
  // Cada paso empieza arriba.
  const pageId = page?.id;
  useEffect(() => y.set(0), [pageId, y]);
  const list = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const reduce = useReduceMotion();
  useEffect(() => {
    if (top !== undefined) list.current?.scrollTo({ y: 0, animated: !reduce });
  }, [reduce, top]);
  const body = scroll ? (
    <Animated.ScrollView
      ref={list}
      onScroll={onScroll}
      style={{ flex: 1 }}
      contentContainerStyle={[styles.page, { flexGrow: 1, paddingBottom: fab ? bottom : add ? layout.fab + 2 * space.lg : space.xxl }]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {children}
    </Animated.ScrollView>
  ) : (
    <View style={[styles.page, { flex: 1 }]}>{children}</View>
  );
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: c.bg }}>
      {header}
      <View style={{ flex: 1 }}>
        {page ? <Pager {...page}>{body}</Pager> : body}
        {header && scroll && <ScrollEdge y={y} />}
        {add && (
          <Press accessibilityLabel={add.label} onPress={add.onPress} style={[styles.add, { bottom: fab ? overBar : space.lg, backgroundColor: c.primary, boxShadow: c.floatShadow }]}>
            <Icon name="plus" size={28} color={c.onPrimary} />
          </Press>
        )}
      </View>
      {footer && <View style={styles.footer}>{footer}</View>}
    </SafeAreaView>
  );
};

export type Tone = 'surface' | 'primary' | 'accent' | 'good' | 'warn' | 'bad' | 'neutral';

/** Fondo suave, texto legible encima y color del icono, por tono. */
export const toneOf = (c: Palette, tone: Tone) =>
  ({
    surface: { bg: c.surface, fg: c.text, icon: c.primary },
    primary: { bg: c.primarySoft, fg: c.onPrimarySoft, icon: c.onPrimarySoft },
    accent: { bg: c.accentSoft, fg: c.onAccentSoft, icon: c.onAccentSoft },
    good: { bg: c.goodSoft, fg: c.onGoodSoft, icon: c.onGoodSoft },
    warn: { bg: c.warnSoft, fg: c.onWarnSoft, icon: c.onWarnSoft },
    bad: { bg: c.badSoft, fg: c.onBadSoft, icon: c.onBadSoft },
    neutral: { bg: c.surfaceAlt, fg: c.text, icon: c.textMuted },
  })[tone];

/** Estilo de tarjeta según el tono: solo la blanca se eleva (sombra en claro, borde en oscuro). */
export const useCardStyle = (tone: Tone = 'surface'): ViewStyle => {
  const c = useTheme();
  return {
    backgroundColor: toneOf(c, tone).bg,
    borderColor: tone === 'surface' ? c.cardBorder : 'transparent',
    ...(tone === 'surface' && { boxShadow: c.cardShadow }),
  };
};

export const Card = ({ children, tone = 'surface', style }: { children: ReactNode; tone?: Tone; style?: StyleProp<ViewStyle> }) => (
  <View style={[styles.card, useCardStyle(tone), style]}>{children}</View>
);

/** Tarjeta que se toca. */
export const PressCard = ({
  children,
  tone = 'surface',
  style,
  ...rest
}: Omit<ComponentProps<typeof Press>, 'style'> & { tone?: Tone; style?: StyleProp<ViewStyle> }) => (
  <Press {...rest} style={[styles.card, useCardStyle(tone), style]}>
    {children}
  </Press>
);

/** Uno principal por pantalla; los demás, grises o solo texto. `scene` va sobre la escena verde. */
export type ButtonKind = 'soft' | 'scene' | 'sceneGhost' | 'primary' | 'secondary' | 'neutral' | 'ghost' | 'danger' | 'dangerSoft' | 'dangerGhost';

export const buttonColors = (c: Palette, kind: ButtonKind) =>
  ({
    primary: { bg: c.primary, fg: c.onPrimary },
    secondary: { bg: c.surfaceAlt, fg: c.text },
    neutral: { bg: c.surfaceAlt, fg: c.text },
    // Acción de una fila, teñida.
    soft: { bg: c.primarySoft, fg: c.onPrimarySoft },
    // Sobre la escena verde: papel claro con texto oscuro, en los dos temas.
    scene: { bg: c.onScene, fg: c.scene },
    sceneGhost: { bg: 'transparent', fg: c.onScene },
    ghost: { bg: 'transparent', fg: c.primary },
    danger: { bg: c.bad, fg: c.onBad },
    dangerSoft: { bg: c.badSoft, fg: c.onBadSoft },
    dangerGhost: { bg: 'transparent', fg: c.bad },
  })[kind];

const isText = (kind: ButtonKind) => kind === 'ghost' || kind === 'sceneGhost' || kind === 'dangerGhost';

/** El principal pesa más que el que lo acompaña, y el de solo texto, menos. */
export const buttonSize = (kind: ButtonKind): ViewStyle => ({
  minHeight: isText(kind) ? TOUCH : kind === 'secondary' || kind === 'neutral' ? layout.secondary : layout.field,
});

export const Button = ({
  label,
  onPress,
  kind = 'primary',
  icon,
  trailing,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  /** Icono a la derecha (avanzar, terminar). */
  trailing?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) => {
  const c = useTheme();
  // Deshabilitado: gris legible, no el color de marca a media opacidad.
  const { bg, fg } = disabled ? { bg: isText(kind) ? 'transparent' : c.surfaceAlt, fg: c.textMuted } : buttonColors(c, kind);
  const off = disabled || loading;
  return (
    <Press
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy: loading }}
      onPress={onPress}
      disabled={off}
      style={[styles.button, buttonSize(kind), { backgroundColor: bg }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon && <Icon name={icon} size={20} color={fg} />}
      <AppText variant="heading" color={fg} style={styles.buttonLabel}>
        {loading ? t('Un momento…') : label}
      </AppText>
      {trailing && !loading && <Icon name={trailing} size={18} color={fg} />}
    </Press>
  );
};

/** Botón compacto dentro de una fila (Aportar, Pagar). Se ve de 40 dp y responde en 48. */
export const SmallButton = ({
  label,
  onPress,
  kind = 'secondary',
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  accessibilityLabel?: string;
}) => {
  const { bg, fg } = buttonColors(useTheme(), kind);
  return (
    <Press accessibilityLabel={accessibilityLabel ?? label} onPress={onPress} hitSlop={4} style={[styles.small, { backgroundColor: bg }]}>
      <AppText variant="label" color={fg}>
        {label}
      </AppText>
    </Press>
  );
};

export const IconButton = ({
  icon,
  label,
  onPress,
  color,
  filled,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  /** Con fondo gris redondo, para cambiar de mes o cerrar. */
  filled?: boolean;
  disabled?: boolean;
}) => {
  const c = useTheme();
  return (
    <Press accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={styles.iconButton}>
      <View style={[styles.iconDisc, filled && { backgroundColor: c.surfaceAlt }, disabled && { opacity: 0.35 }]}>
        <Icon name={icon} color={color} />
      </View>
    </Press>
  );
};

export const Chip = ({
  label,
  selected,
  onPress,
  icon,
  tone,
  tight,
  ...rest
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: string;
  /** Siempre teñido con su tono (necesidad). */
  tone?: Tone;
  /** Menos margen, para que varios quepan en una fila. */
  tight?: boolean;
} & Omit<PressableProps, 'style' | 'children'>) => {
  const c = useTheme();
  const look = tone ? toneOf(c, tone) : null;
  // Elegido se tiñe, no se rellena: el color fuerte queda para la acción principal.
  const fg = look ? look.fg : selected ? c.onPrimarySoft : c.text;
  const iconColor = look ? look.icon : fg;
  return (
    <Press
      accessibilityRole="radio"
      accessibilityLabel={label}
      {...rest}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: look ? look.bg : selected ? c.primarySoft : c.surfaceAlt,
          borderColor: look && selected ? look.icon : 'transparent',
        },
        tight && { paddingHorizontal: space.sm },
      ]}
    >
      {icon && <Icon name={icon} size={20} color={iconColor} />}
      {label !== '' && (
        <AppText variant={selected ? 'label' : 'note'} color={fg} style={!selected && { fontFamily: font.medium }}>
          {label}
        </AppText>
      )}
    </Press>
  );
};

/** Icono dentro de un cuadro o círculo teñido: marca de cada fila. */
export const IconTile = ({
  icon,
  tone = 'primary',
  size = 40,
  round,
}: {
  icon: string;
  tone?: Tone;
  size?: number;
  round?: boolean;
}) => {
  const c = useTheme();
  const look = toneOf(c, tone);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: round ? radius.pill : radius.md,
        backgroundColor: look.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={look.icon} />
    </View>
  );
};

/** Icono de una fila en su círculo: relleno y en color si ya tiene un dato; de contorno y gris si está vacío. */
export const RowMark = ({ icon, on, tone = 'primary' }: { icon: string; on: boolean; tone?: Tone }) => <IconTile round icon={on ? solidIcon(icon) : icon} tone={on ? tone : 'neutral'} />;

/** Fila de lista: icono, título, detalle y algo a la derecha. Con onPress lleva flecha. */
export const ListRow = ({
  icon,
  iconColor,
  tone,
  title,
  detail,
  value,
  right,
  checked,
  flush,
  filled,
  arrow = true,
  label,
  onPress,
}: {
  icon?: string;
  /** Para avisar o borrar: tiñe el icono y el título. */
  iconColor?: string;
  /** Color del icono cuando dice un estado (bien, cuidado, mal). */
  tone?: Tone;
  title: string;
  detail?: string;
  value?: string;
  right?: ReactNode;
  /** La fila es una opción de una lista de la que se elige una. */
  checked?: boolean;
  /** Suelta en la pantalla, sin tarjeta alrededor. */
  flush?: boolean;
  /** El icono va en un círculo (`RowMark`); dice si la fila ya tiene su dato. */
  filled?: boolean;
  /** false: se toca, pero no lleva a otra pantalla. */
  arrow?: boolean;
  /** Para el lector de pantalla, si `right` dice algo que no está en los textos. */
  label?: string;
  onPress?: () => void;
}) => {
  const c = useTheme();
  const [pressed, setPressed] = useState(false);
  const body = (
    <>
      {icon && filled !== undefined && <RowMark icon={icon} on={filled} tone={tone} />}
      {icon && filled === undefined && <Icon name={icon} size={24} color={iconColor ?? (tone && tone !== 'surface' && tone !== 'primary' && tone !== 'neutral' ? c[tone] : c.textMuted)} />}
      {/* Un valor largo baja a la línea siguiente; con detalle ya hay dos líneas y se queda al lado. Nunca aplasta el título. */}
      <View style={[styles.listText, !detail && { flexWrap: 'wrap' }]}>
        <View style={detail ? { flex: 1, minWidth: '35%' } : { flexGrow: 1, flexShrink: 1 }}>
          <AppText variant="row" color={iconColor}>
            {title}
          </AppText>
          {detail && (
            <AppText variant="note" muted>
              {detail}
            </AppText>
          )}
        </View>
        {value && (
          <AppText variant="note" muted money style={{ flexShrink: 1, textAlign: detail ? 'right' : 'left' }}>
            {value}
          </AppText>
        )}
      </View>
      {right}
      {checked !== undefined ? (
        <Icon name={checked ? 'check-circle' : 'circle-outline'} size={24} color={checked ? c.primary : c.borderStrong} />
      ) : (
        onPress && arrow && <Icon name="chevron-right" size={20} color={c.textMuted} />
      )}
    </>
  );
  const box = [styles.listRow, flush && styles.flushRow];
  if (!onPress) return <View style={box}>{body}</View>;
  return (
    <Pressable
      accessibilityRole={checked === undefined ? 'button' : 'radio'}
      accessibilityState={checked === undefined ? undefined : { checked }}
      accessibilityLabel={label ?? [title, detail, value].filter(Boolean).join(', ')}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={[box, pressed && (flush ? { opacity: 0.6 } : { backgroundColor: c.surfaceAlt })]}
    >
      {body}
    </Pressable>
  );
};

/** Título de un grupo: chico y gris, para que mande lo de abajo. */
export const GroupTitle = ({ title, right }: { title: string; right?: ReactNode }) => (
  <Row style={{ justifyContent: 'space-between' }}>
    <AppText variant="label" muted accessibilityRole="header" style={{ flex: 1, paddingLeft: space.xs }}>
      {title}
    </AppText>
    {right}
  </Row>
);

/** Grupo de filas en una sola tarjeta, con líneas entre ellas. `marked`: sus iconos van en círculo y la línea empieza donde el texto. */
export const ListGroup = ({ title, marked, children }: { title?: string; marked?: boolean; children: ReactNode }) => {
  const c = useTheme();
  const rows = (Array.isArray(children) ? (children as ReactNode[]).flat() : [children]).filter(Boolean);
  return (
    <View style={{ gap: space.sm }}>
      {title && <GroupTitle title={title} />}
      <Card style={styles.group}>
        {rows.map((row, i) => (
          <View key={i}>
            {i > 0 && <View style={[styles.divider, marked && styles.insetDivider, { backgroundColor: c.border }]} />}
            {row}
          </View>
        ))}
      </Card>
    </View>
  );
};

export const SectionTitle = ({ title, right }: { title: string; right?: ReactNode }) => (
  <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
    <AppText variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
      {title}
    </AppText>
    {right}
  </Row>
);

/** Enlace corto a la derecha de un título ("Ver todo"). */
export const TextLink = ({ label, onPress }: { label: string; onPress: () => void }) => {
  const c = useTheme();
  return (
    <Press accessibilityRole="link" accessibilityLabel={label} onPress={onPress} hitSlop={{ top: 14, bottom: 14, left: 12, right: 8 }}>
      <AppText variant="label" color={c.primary}>
        {label}
      </AppText>
    </Press>
  );
};

export const Row = ({ children, gap = space.sm, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
);

export const Wrap = ({ children }: { children: ReactNode }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View>
);

export const styles = StyleSheet.create({
  edge: { position: 'absolute', left: 0, right: 0, top: 0, height: EDGE },
  tabular: { fontVariant: ['tabular-nums'] },
  page: { paddingHorizontal: space.page, paddingTop: space.xs, gap: space.lg },
  footer: { paddingHorizontal: space.page, paddingTop: space.sm, paddingBottom: space.lg, gap: space.sm },
  add: { position: 'absolute', right: space.page, width: layout.fab, height: layout.fab, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  divider: { height: 1, marginHorizontal: space.lg },
  insetDivider: { marginLeft: space.lg + 40 + space.md, marginRight: 0 },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: space.lg, gap: space.md },
  group: { padding: 0, gap: 0, overflow: 'hidden' },
  button: {
    borderRadius: radius.control,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonLabel: { flexShrink: 1, textAlign: 'center' },
  small: { minHeight: 40, borderRadius: radius.md, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center' },
  iconButton: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  iconDisc: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  chip: {
    minHeight: TOUCH,
    minWidth: TOUCH,
    paddingHorizontal: space.lg,
    borderRadius: radius.control,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs + 2,
  },
  listRow: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  listText: { flex: 1, flexDirection: 'row', alignItems: 'center', columnGap: space.md },
  flushRow: { minHeight: TOUCH, paddingHorizontal: 0, paddingVertical: space.xs },
});
