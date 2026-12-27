import { useContainer } from '@/app/main/session/container-context';
import { type Lang, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { AppText, ListGroup, ListRow, Screen } from '@/app/shared/presentation/components/primitives';
import { formatDate, formatMoney } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';

/** Cada idioma se nombra a sí mismo: se reconoce aunque la app esté en el otro. */
const LANGS: { value: Lang; title: string }[] = [
  { value: 'es', title: 'Español' },
  { value: 'en', title: 'English' },
];

export const LanguageScreen = () => {
  const { budget } = useContainer();
  const lang = usePrefs((p) => p.lang);
  return (
    <Screen header={<BackHeader title={t('Idioma')} />} edges={['top', 'bottom']}>
      <ListGroup>
        {LANGS.map((x) => (
          <ListRow key={x.value} title={x.title} checked={lang === x.value} onPress={() => lang !== x.value && setPrefs({ lang: x.value })} />
        ))}
      </ListGroup>
      <AppText variant="note" muted money style={{ textAlign: 'center' }}>
        {t('Se aplica al instante. Verás {amount} y {date}', { amount: formatMoney(123_450), date: formatDate(budget.today()) })}
      </AppText>
      <AppText variant="note" muted style={{ textAlign: 'center' }}>
        {t('Lo que escribiste no se traduce')}
      </AppText>
    </Screen>
  );
};
