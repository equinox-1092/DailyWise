import { AppText, Row } from './primitives';

/** Una línea de una cuenta: qué es y cuánto. */
export const AmountLine = ({ label, value, strong, tight, color }: { label: string; value: string; strong?: boolean; /** Varias cuentas juntas en una tarjeta. */ tight?: boolean; color?: string }) => (
  <Row style={{ justifyContent: 'space-between', minHeight: tight ? 30 : 40 }}>
    <AppText variant={strong ? 'heading' : tight ? 'note' : 'body'} muted={tight && !strong} color={color} style={{ flex: 1 }}>
      {label}
    </AppText>
    <AppText variant={strong ? 'heading' : tight ? 'label' : 'row'} color={color} money>
      {value}
    </AppText>
  </Row>
);
