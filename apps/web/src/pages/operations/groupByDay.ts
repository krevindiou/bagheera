import type { Operation } from '../../domain/referenceData';

export interface DayGroup {
  date: string;
  // Minor units, credits minus debits.
  total: number;
  items: Operation[];
}

/** A page of operations as days, in the list's own (value date) order. */
export function groupByDay(items: Operation[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const item of items) {
    let group = groups.at(-1);
    if (group?.date !== item.valueDate) {
      group = { date: item.valueDate, total: 0, items: [] };
      groups.push(group);
    }
    group.items.push(item);
    group.total += (item.credit ?? 0) - (item.debit ?? 0);
  }
  return groups;
}
