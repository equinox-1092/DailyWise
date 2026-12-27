import { useState } from 'react';
import type { Category } from '@/app/features/categories/domain/category';
import { t } from '@/app/shared/i18n';
import { Chip, Wrap } from '@/app/shared/presentation/components/primitives';
import { categoryLabel } from './category-label';

/** Categorías para elegir una. `short`: la elegida y otra; el resto, detrás de "Más". */
export const CategoryChips = ({ categories, value, onChange, short }: { categories: Category[]; value: number | null; onChange: (id: number) => void; short?: boolean }) => {
  const [open, setOpen] = useState(!short);
  // Las dos a la vista no cambian de sitio al alternar entre ellas; solo entra una nueva si se eligió en "Más".
  const [front, setFront] = useState<number[]>([]);
  const ids = categories.map((x) => x.id);
  const known = front.filter((id) => ids.includes(id));
  // La de un gasto viejo puede estar archivada: no está en la lista y no se marca ninguna.
  const chosen = value !== null && ids.includes(value) ? value : null;
  if (short && ((chosen !== null && !known.includes(chosen)) || known.length < Math.min(2, ids.length))) {
    const rest = [...new Set([...known, ...ids])].filter((id) => id !== chosen);
    setFront((chosen === null ? rest : [chosen, ...rest]).slice(0, 2));
  }
  const shown = open ? categories : front.flatMap((id) => categories.find((x) => x.id === id) ?? []);
  return (
    <Wrap>
      {shown.map((x) => (
        <Chip
          key={x.id}
          label={categoryLabel(x.name)}
          icon={x.icon}
          selected={value === x.id}
          onPress={() => {
            onChange(x.id);
            if (short) setOpen(false);
          }}
        />
      ))}
      {!open && categories.length > shown.length && (
        <Chip label={t('Más')} selected={false} accessibilityRole="button" accessibilityLabel={t('Ver todas las categorías')} onPress={() => setOpen(true)} />
      )}
    </Wrap>
  );
};
