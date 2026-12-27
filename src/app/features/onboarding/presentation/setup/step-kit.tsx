import type { SetupDraft, StepErrors } from '@/app/features/onboarding/domain/setup-draft';
import type { LocalDate } from '@/app/shared/domain/calendar';
import type { DomainErrorCode } from '@/app/shared/domain/errors';
import { AppText } from '@/app/shared/presentation/components/primitives';
import { errorMessage } from '@/app/shared/presentation/format/error-messages';
import { View } from 'react-native';
import { space } from '@/app/shared/presentation/theme/tokens';

export interface StepProps {
  draft: SetupDraft;
  update: (patch: Partial<SetupDraft>) => void;
  errors: StepErrors;
  today: LocalDate;
}

export const errorFor = (errors: StepErrors, field: string): string | undefined => {
  const code = errors[field] as DomainErrorCode | undefined;
  return code ? errorMessage(code) : undefined;
};

/** Una pregunta por pantalla, al centro. */
export const Question = ({ title, help }: { title: string; help?: string }) => (
  <View style={{ gap: space.sm, paddingTop: space.md }}>
    <AppText variant="headline" accessibilityRole="header" style={{ textAlign: 'center' }}>
      {title}
    </AppText>
    {help && (
      <AppText muted style={{ textAlign: 'center' }}>
        {help}
      </AppText>
    )}
  </View>
);

export const SubTitle = ({ text }: { text: string }) => (
  <AppText variant="heading" accessibilityRole="header">
    {text}
  </AppText>
);
