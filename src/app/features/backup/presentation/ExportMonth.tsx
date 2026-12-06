import { useState } from 'react';
import type { Movement } from '@/app/features/movements/domain/movement';
import { useAppStore, useUserId } from '@/app/main/session/app-store';
import { useContainer } from '@/app/main/session/container-context';
import type { MonthKey } from '@/app/shared/domain/calendar';
import { AppText, Button, Card, Row } from '@/app/shared/presentation/components/primitives';
import { describeShareError } from '@/app/shared/presentation/format/error-messages';
import { monthLabel } from '@/app/shared/presentation/format/format';
import { monthReportHtml, movementsCsv } from './reports';

/** Exporta el mes elegido como PDF (para leer) o CSV (para Excel/Sheets) y abre la hoja de compartir. */
export const ExportMonth = ({ month }: { month: MonthKey }) => {
  const userId = useUserId();
  const showToast = useAppStore((s) => s.showToast);
  const { movements, categoryCatalog, backup } = useContainer();
  const [busy, setBusy] = useState<'PDF' | 'CSV' | null>(null);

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
      categoryNames: Object.fromEntries(categories.map((c) => [c.id, c.name])),
      categoryBudgets: Object.fromEntries(categories.map((c) => [c.id, c.monthlyBudgetCents])),
    };
  };

  const run = async (kind: 'PDF' | 'CSV') => {
    setBusy(kind);
    try {
      const data = await load();
      const name = `dailywise-${month}`;
      if (kind === 'PDF') await backup.sharePdf(`${name}.pdf`, monthReportHtml({ month, ...data }));
      else await backup.shareText(`${name}.csv`, 'text/csv', movementsCsv(data.movements, data.categoryNames));
    } catch (e) {
      showToast({ message: describeShareError(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <AppText variant="heading">Exportar {monthLabel(month)}</AppText>
      <AppText variant="caption" muted>
        PDF para leer o guardar; CSV para abrir en Excel o Google Sheets.
      </AppText>
      <Row>
        <Button label="PDF" icon="file-pdf-box" kind="secondary" onPress={() => void run('PDF')} loading={busy === 'PDF'} disabled={busy !== null} style={{ flex: 1 }} />
        <Button label="CSV" icon="file-delimited-outline" kind="secondary" onPress={() => void run('CSV')} loading={busy === 'CSV'} disabled={busy !== null} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
};
