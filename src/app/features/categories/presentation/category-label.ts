import { DEFAULT_CATEGORIES } from '@/app/features/categories/domain/category';
import { t } from '@/app/shared/i18n';

const DEFAULT_NAMES = new Set(DEFAULT_CATEGORIES.map((c) => c.name));

/** Solo se traducen las categorías que creó la app; las del usuario se muestran tal cual. */
export const categoryLabel = (name: string): string => (DEFAULT_NAMES.has(name) ? t(name) : name);
