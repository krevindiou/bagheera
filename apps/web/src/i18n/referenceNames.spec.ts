import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from './index';
import { referenceName } from './referenceNames';

// The lookup itself is @bagheera/reference-data's (reference-names.spec.ts).
describe('referenceName', () => {
  afterEach(() => {
    void setLocale('en');
  });

  it('follows the active locale', async () => {
    expect(referenceName('paymentMethods', 'Credit card')).toBe('Credit card');
    await setLocale('fr');
    expect(referenceName('paymentMethods', 'Credit card')).toBe('Carte bancaire');
  });
});
