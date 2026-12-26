import { useContainer } from '@/app/main/session/container-context';
import { type Lang, t } from '@/app/shared/i18n';
import { BackHeader } from '@/app/shared/presentation/components/BackHeader';
import { OptionCard } from '@/app/shared/presentation/components/inputs';
import { AppText, ListGroup, ListRow, Screen } from '@/app/shared/presentation/components/primitives';
import { formatMoney, fullDate } from '@/app/shared/presentation/format/format';
import { setPrefs, usePrefs } from '@/app/shared/presentation/prefs';
import { space } from '@/app/shared/presentation/theme/tokens';

/** Cada idioma se nombra a sí mismo: se reconoce aunque la app esté en el otro. */
const LANGS: { value: Lang; title: string; example: string; icon: string }[] = [
  { value: 'es', title: 'Español (Perú)', example: 'Textos y fechas en español', icon: 'alpha-e-box-outline' },
  { value: 'en', title: 'English', example: 'Text and dates in English', icon: 'alphabetical-variant' },
];

export const LanguageScreen = () => {
  const { budget } = useContainer();
  const lang = usePrefs((p) => p.lang);
  return (
    <Screen header={<BackHeader title={t('Idioma')} />} edges={['top', 'bottom']}>
      {LANGS.map((x) => (
        <OptionCard key={x.value} title={x.title} example={x.example} icon={x.icon} selected={lang === x.value} onPress={() => lang !== x.value && setPrefs({ lang: x.value })} />
      ))}
      <AppText variant="caption" muted style={{ paddingLeft: space.xs }}>
        {t('Se aplica al instante. Lo que escribiste no se traduce.')}
      </AppText>
      <ListGroup title={t('Formato de ejemplo')}>
        <ListRow title={t('Moneda')} value={formatMoney(123_450)} />
        <ListRow title={t('Fecha')} value={fullDate(budget.today())} />
      </ListGroup>
    </Screen>
  );
};
