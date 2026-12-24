import { describe, expect, it } from 'vitest';
import { REFERENCE_NAMES, referenceNameIn, referenceSlug } from './reference-names.js';

describe('referenceNameIn', () => {
  it('translates a seeded name by its alphanumeric slug', () => {
    expect(referenceSlug(' Taxi and ride-hailing ')).toBe('taxi_and_ride_hailing');
    expect(referenceNameIn('fr', 'categories', 'Taxi and ride-hailing')).toBe('Taxi et VTC');
    expect(referenceNameIn('fr', 'paymentMethods', 'Credit card')).toBe('Carte bancaire');
    expect(referenceNameIn('en', 'paymentMethods', 'Credit card')).toBe('Credit card');
  });

  it('looks a name up only in its own kind, and keeps an unknown one', () => {
    expect(referenceNameIn('fr', 'paymentMethods', 'Transfer')).toBe('Virement');
    expect(referenceNameIn('fr', 'categories', 'Transfer')).toBe('Transfer');
    expect(referenceNameIn('fr', 'categories', 'Brand new category')).toBe('Brand new category');
  });

  it('gives every locale the same keys', () => {
    for (const kind of ['paymentMethods', 'categories'] as const) {
      expect(Object.keys(REFERENCE_NAMES.fr[kind]).sort()).toEqual(
        Object.keys(REFERENCE_NAMES.en[kind]).sort(),
      );
    }
  });
});
