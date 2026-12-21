import type { ReportMeasure } from '@bagheera/reference-data';
import type { Category } from '../../domain/referenceData';

// Expenses are debit categories, income credit ones, the net takes both.
export function categoriesForMeasure(categories: Category[], measure: ReportMeasure): Category[] {
  if (measure === 'net') return categories;
  const type = measure === 'expense' ? 'debit' : 'credit';
  return categories.filter((c) => c.type === type);
}

// The selected ids the measure still accepts, and how many it no longer does
// (so the form can tell the member).
export function dropIncompatibleCategories(
  ids: string[],
  categories: Category[],
  measure: ReportMeasure,
): { kept: string[]; dropped: number } {
  const allowed = new Set(categoriesForMeasure(categories, measure).map((c) => c.id));
  const kept = ids.filter((id) => allowed.has(id));
  return { kept, dropped: ids.length - kept.length };
}
