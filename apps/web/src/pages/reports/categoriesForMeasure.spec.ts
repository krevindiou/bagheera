import { describe, expect, it } from 'vitest';
import type { Category } from '../../domain/referenceData';
import { categoriesForMeasure, dropIncompatibleCategories } from './categoriesForMeasure';

const categories: Category[] = [
  { id: 'food', parentId: null, type: 'debit', name: 'Food' },
  { id: 'rent', parentId: null, type: 'debit', name: 'Rent' },
  { id: 'salary', parentId: null, type: 'credit', name: 'Salary' },
];

const ids = (list: Category[]) => list.map((c) => c.id);

describe('categoriesForMeasure', () => {
  it('keeps the debit categories for expenses', () => {
    expect(ids(categoriesForMeasure(categories, 'expense'))).toEqual(['food', 'rent']);
  });

  it('keeps the credit categories for income', () => {
    expect(ids(categoriesForMeasure(categories, 'income'))).toEqual(['salary']);
  });

  it('keeps every category for the net', () => {
    expect(ids(categoriesForMeasure(categories, 'net'))).toEqual(['food', 'rent', 'salary']);
  });
});

describe('dropIncompatibleCategories', () => {
  it('counts the selected categories the measure no longer accepts', () => {
    expect(dropIncompatibleCategories(['food', 'salary', 'rent'], categories, 'income')).toEqual({
      kept: ['salary'],
      dropped: 2,
    });
  });

  it('drops nothing for the net or when all are compatible', () => {
    expect(dropIncompatibleCategories(['food', 'salary'], categories, 'net')).toEqual({
      kept: ['food', 'salary'],
      dropped: 0,
    });
    expect(dropIncompatibleCategories(['food'], categories, 'expense')).toEqual({
      kept: ['food'],
      dropped: 0,
    });
  });

  it('drops an id that matches no category', () => {
    expect(dropIncompatibleCategories(['gone'], categories, 'expense')).toEqual({
      kept: [],
      dropped: 1,
    });
  });
});
