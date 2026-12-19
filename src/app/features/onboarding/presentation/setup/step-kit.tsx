import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import type { LocalDate } from '@/app/shared/domain/calendar';
import type { DomainErrorCode } from '@/app/shared/domain/errors';
import type { SetupDraft, StepErrors } from '@/app/features/onboarding/domain/setup-draft';
import { t } from '@/app/shared/i18n';
import { CentsInput, DateInput } from '@/app/shared/presentation/components/inputs';
import { AppText, Button, Card, Row } from '@/app/shared/presentation/components/primitives';
import { errorMessage } from '@/app/shared/presentation/format/error-messages';
import { space } from '@/app/shared/presentation/theme/tokens';

export { CentsInput, DateInput };

export interface StepProps {
  draft: SetupDraft;
  update: (patch: Partial<SetupDraft>) => void;
  errors: StepErrors;
  today: LocalDate;
  /** Cambio de perfil: no se repiten preguntas ya respondidas (como el saldo). */
  editing?: boolean;
}

export const errorFor = (errors: StepErrors, field: string): string | undefined => {
  const code = errors[field] as DomainErrorCode | undefined;
  return code ? errorMessage(code) : undefined;
};

export const Question = ({ title, help }: { title: string; help?: string }) => (
  <View style={{ gap: space.xs }}>
    <AppText variant="headline" accessibilityRole="header">
      {title}
    </AppText>
    {help && <AppText muted>{help}</AppText>}
  </View>
);

/** Ayuda para decidir: una pregunta de sí/no que elige la opción. */
export const NotSureHelper = ({ question, onYes, onNo }: { question: string; onYes: () => void; onNo: () => void }) => {
  const [open, setOpen] = useState(false);
  if (!open) return <Button label={t('No estoy seguro')} kind="ghost" icon="help-circle-outline" onPress={() => setOpen(true)} />;
  return (
    <Card>
      <AppText>{question}</AppText>
      <Row>
        <Button label={t('Sí')} kind="secondary" onPress={onYes} style={{ flex: 1 }} />
        <Button label={t('No')} kind="secondary" onPress={onNo} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
};

export const Note = ({ children }: { children: ReactNode }) => (
  <AppText variant="caption" muted>
    {children}
  </AppText>
);
