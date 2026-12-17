import { defineComponent, h } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { readChartPalette } from '../components/chartColors';
import { asMockedApiClient, mockApiClient } from '../test-support/mockApiClient';
import { withGlobalPlugins } from '../test-support/withGlobalPlugins';

vi.mock('../api/client', () => ({ apiClient: mockApiClient() }));

import { apiClient as realApiClient } from '../api/client';
import { useCurrencyColors, useMainCurrency } from './useCurrencyColors';

const apiClient = asMockedApiClient(realApiClient);

async function mountColorFor() {
  let colorFor!: ReturnType<typeof useCurrencyColors>;
  mount(
    defineComponent({
      setup() {
        colorFor = useCurrencyColors();
        return () => h('div');
      },
    }),
    withGlobalPlugins(),
  );
  await flushPromises();
  return colorFor;
}

async function colorsFor(currencies: string[], held: string[]) {
  apiClient.GET.mockResolvedValue({
    data: held.map((currency, i) => ({ id: `a${i}`, currency })),
    error: undefined,
    response: new Response(),
  });
  const colorFor = await mountColorFor();
  return currencies.map((currency) => colorFor(currency));
}

const [first, second, third] = readChartPalette().series;

describe('useCurrencyColors', () => {
  beforeEach(() => {
    apiClient.GET.mockReset();
  });

  it('draws a single-currency member entirely in the first series color', async () => {
    expect(await colorsFor(['EUR'], ['EUR', 'EUR'])).toEqual([first]);
  });

  it('gives the first color to the currency on the most accounts, the next ones alphabetically', async () => {
    expect(await colorsFor(['EUR', 'USD', 'CHF'], ['EUR', 'EUR', 'USD', 'CHF'])).toEqual([
      first,
      third,
      second,
    ]);
    expect(await colorsFor(['EUR', 'USD'], ['USD', 'USD', 'EUR'])).toEqual([second, first]);
  });

  it('breaks a tie alphabetically, so the choice is stable', async () => {
    expect(await colorsFor(['EUR', 'USD'], ['USD', 'EUR'])).toEqual([first, second]);
  });

  it('shares the third color past three currencies', async () => {
    expect(await colorsFor(['JPY'], ['EUR', 'EUR', 'USD', 'CHF', 'JPY'])).toEqual([third]);
  });

  it('draws in the first color with no accounts', async () => {
    expect(await colorsFor(['EUR'], [])).toEqual([first]);
  });

  it('draws in the first color while the accounts are loading, so no other color flashes', async () => {
    apiClient.GET.mockReturnValue(new Promise(() => {}));
    const colorFor = await mountColorFor();
    expect(colorFor('EUR')).toBe(first);
  });

  it('draws a currency no account holds in the third color', async () => {
    expect(await colorsFor(['GBP'], ['EUR', 'USD'])).toEqual([third]);
  });
});

async function mainCurrencyFor(held: string[]) {
  apiClient.GET.mockResolvedValue({
    data: held.map((currency, i) => ({ id: `a${i}`, currency })),
    error: undefined,
    response: new Response(),
  });
  let main!: ReturnType<typeof useMainCurrency>;
  // A plain options object: a second defineComponent trips one-component-per-file.
  mount(
    {
      setup() {
        main = useMainCurrency();
        return () => h('div');
      },
    },
    withGlobalPlugins(),
  );
  await flushPromises();
  return main.value;
}

describe('useMainCurrency', () => {
  beforeEach(() => {
    apiClient.GET.mockReset();
  });

  it('gives the main currency: most accounts, then alphabetical', async () => {
    expect(await mainCurrencyFor(['EUR', 'EUR', 'USD'])).toBe('EUR');
    expect(await mainCurrencyFor(['USD', 'EUR'])).toBe('EUR');
    expect(await mainCurrencyFor([])).toBeUndefined();
  });
});

