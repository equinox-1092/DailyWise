import { useState } from 'react';
import { PAYMENT_APPS, parseNotification } from '@/app/features/detections/domain/parsers/sources';
import { isSensitive } from '@/app/features/detections/domain/security-filter';
import { useAppStore } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { Choice, TextField } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Screen } from '@/app/shared/presentation/components/primitives';
import { formatMoney } from '@/app/shared/presentation/format/format';

/** Solo desarrollo (routes/simulador.tsx la deja fuera de producción). Por eso sus textos no se traducen. */
export const SimulatorScreen = () => {
  const { detections } = useContainer();
  const invalidate = useAppStore((s) => s.invalidate);
  const [packageName, setPackageName] = useState(PAYMENT_APPS[0].packageName);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState('');
  const found = parseNotification({ packageName, title, text, postedAt: 0 });

  const save = async () => {
    const saved = await detections.process({ packageName, title, text, postedAt: Date.now() });
    invalidate();
    setResult(saved ? 'Guardado como pendiente.' : 'Ignorado: repetido, detección desactivada o app no permitida.');
  };

  return (
    <Screen header={<BackHeader title="Simulador de avisos" />} edges={['top', 'bottom']}>
      <Choice options={PAYMENT_APPS.map((a) => ({ value: a.packageName, label: a.label }))} value={packageName} onChange={setPackageName} />
      <TextField label="Título del aviso" value={title} onChangeText={setTitle} />
      <TextField label="Texto del aviso" value={text} onChangeText={setText} multiline />
      <Card>
        <AppText variant="heading">{found ? 'Se extraería' : isSensitive(`${title}. ${text}`) ? 'Descartado por el filtro de seguridad' : 'No se reconoce como pago'}</AppText>
        {found && (
          <AppText>
            {[
              `Origen: ${found.source}`,
              `Monto: ${formatMoney(found.amountCents)}`,
              `Tipo: ${found.type ?? 'por definir'}`,
              `Contraparte: ${found.counterparty ?? '(vacío)'}`,
              `Motivo: ${found.reason ?? '(vacío)'}`,
            ].join('\n')}
          </AppText>
        )}
      </Card>
      <Button label="Guardar como pendiente" disabled={!found} onPress={() => void save()} />
      {result !== '' && <AppText muted>{result}</AppText>}
    </Screen>
  );
};
