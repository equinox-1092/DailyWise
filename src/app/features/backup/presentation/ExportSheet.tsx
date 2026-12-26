import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import type { Movement } from '@/app/features/movements/domain/movement';
import { categoryLabel } from '@/app/features/categories/presentation/category-label';
import { useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import { type MonthKey, monthOf } from '@/app/shared/domain/calendar';
import { t } from '@/app/shared/i18n';
import { ErrorText, Sheet } from '@/app/shared/presentation/components/feedback';
import { MonthPicker } from '@/app/shared/presentation/components/month-picker';
import { ListGroup, ListRow } from '@/app/shared/presentation/components/primitives';
import { monthLabel } from '@/app/shared/presentation/format/format';
import { describeShareError } from '@/app/shared/presentation/format/error-messages';
import { useTheme } from '@/app/shared/presentation/theme/tokens';
import { monthReportHtml, movementsCsv } from './reports';

type Kind = 'VER' | 'PDF' | 'CSV';

/** Exporta un mes como PDF (para leer) o CSV (para Excel/Sheets) y abre la hoja de compartir del teléfono. */
export const ExportSheet = ({ visible, initialMonth, onClose }: { visible: boolean; initialMonth: MonthKey; onClose: () => void }) => (
  <Sheet visible={visible} onClose={onClose} title={t('Exportar')}>
    {visible && <ExportForm initialMonth={initialMonth} onDone={onClose} />}
  </Sheet>
);

const ExportForm = ({ initialMonth, onDone }: { initialMonth: MonthKey; onDone: () => void }) => {
  const c = useTheme();
  const userId = useUserId();
  const { budget, movements, categoryCatalog, backup } = useContainer();
  const [month, setMonth] = useState(initialMonth);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const all: Movement[] = [];
    let after = null;
    // Por páginas, con el mismo keyset de la lista: un mes grande no se arma en una sola consulta.
    do {
      const page = await movements.page(userId, { month, limit: 500, after });
      all.push(...page.items);
      after = page.nextCursor;
    } while (after);
    all.reverse(); // de más antiguo a más reciente, como un estado de cuenta
    const [totals, categories] = await Promise.all([movements.monthTotals(userId, month), categoryCatalog.listCategories(userId, true)]);
    return {
      movements: all,
      totals,
      categoryNames: Object.fromEntries(categories.map((x) => [x.id, categoryLabel(x.name)])),
      categoryBudgets: Object.fromEntries(categories.map((x) => [x.id, x.monthlyBudgetCents])),
    };
  };

  const run = async (kind: Kind) => {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const data = await load();
      if (data.movements.length === 0) {
        setError(t('No hay movimientos en {month}. Elige otro mes.', { month: monthLabel(month) }));
        return;
      }
      const name = `dailywise-${month}`;
      const report = () => monthReportHtml({ month, today: budget.today(), ...data });
      if (kind === 'VER') await backup.previewPdf(report());
      else if (kind === 'PDF') await backup.sharePdf(`${name}.pdf`, report());
      else await backup.shareText(`${name}.csv`, 'text/csv', movementsCsv(data.movements, data.categoryNames));
      onDone();
    } catch (e) {
      setError(describeShareError(e));
    } finally {
      setBusy(null);
    }
  };
  /** Lo que cambia en la fila tocada mientras se arma el archivo. */
  const row = (kind: Kind, detail: string) => ({
    detail: busy === kind ? t('Preparando tu reporte…') : detail,
    right: busy === kind ? <ActivityIndicator color={c.primary} /> : undefined,
    onPress: () => void run(kind),
  });

  return (
    <>
      <MonthPicker
        month={month}
        current={monthOf(budget.today())}
        onChange={(m) => {
          setMonth(m);
          setError(null);
        }}
      />
      <ListGroup>
        <ListRow icon="file-eye-outline" tone="primary" title={t('Ver el PDF')} {...row('VER', t('Imprímelo o guárdalo en el teléfono'))} />
        <ListRow icon="file-pdf-box" tone="bad" title={t('Compartir el PDF')} {...row('PDF', t('Por WhatsApp, correo o Drive'))} />
        <ListRow icon="file-delimited-outline" tone="good" title={t('Compartir CSV')} {...row('CSV', t('Datos para Excel o Sheets'))} />
      </ListGroup>
      <ErrorText text={error} />
    </>
  );
};
