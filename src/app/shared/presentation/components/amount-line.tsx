import { AppText, Row } from './primitives';

/** Una línea de una cuenta: qué es y cuánto. */
export const AmountLine = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <Row style={{ justifyContent: 'space-between', minHeight: 40 }}>
    <AppText variant={strong ? 'heading' : 'body'} style={{ flex: 1 }}>
      {label}
    </AppText>
    <AppText variant={strong ? 'heading' : 'row'} money>
      {value}
    </AppText>
  </Row>
);
