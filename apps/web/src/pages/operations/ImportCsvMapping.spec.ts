import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import { withGlobalPlugins } from '../../test-support/withGlobalPlugins';
import { storedMapping, storeMapping, type CsvMapping } from './csvMapping';
import ImportCsvMapping from './ImportCsvMapping.vue';

const REVOLUT = [
  'Type,Product,Started Date,Completed Date,Description,Amount',
  'CARD_PAYMENT,Current,2026-03-05 10:00:00,2026-03-05 11:00:00,"Bakery, Main St",-12.50',
  'TOPUP,Current,2026-03-06 10:00:00,2026-03-06 11:00:00,Employer,1250.00',
  'CARD_PAYMENT,Current,2026-03-07 10:00:00,2026-03-07 11:00:00,Coffee,-3.00',
  'CARD_PAYMENT,Current,2026-03-08 10:00:00,2026-03-08 11:00:00,Books,-9.00',
].join('\n');

async function mountMapping(text = REVOLUT, accountId = 'a1') {
  const wrapper = mount(ImportCsvMapping, {
    ...withGlobalPlugins(),
    props: { file: new File([text], 'revolut.csv'), accountId, disabled: false },
  });
  await flushPromises();
  return wrapper;
}

const sampleOf = (wrapper: Awaited<ReturnType<typeof mountMapping>>) =>
  wrapper
    .findAll('[data-testid="import-csv-sample"] tbody tr')
    .map((tr) => tr.findAll('td').map((td) => td.text()));

describe('ImportCsvMapping', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('names the columns after the header, and shows three rows as read', async () => {
    const wrapper = await mountMapping();

    const options = wrapper.findAll('[data-testid="import-csv-dateColumn"] option');
    expect(options.map((o) => o.text())).toEqual([
      'Type',
      'Product',
      'Started Date',
      'Completed Date',
      'Description',
      'Amount',
    ]);
    await wrapper.get('[data-testid="import-csv-dateColumn"]').setValue('2');
    await wrapper.get('[data-testid="import-csv-labelColumn"]').setValue('4');
    await wrapper.get('[data-testid="import-csv-amountColumn"]').setValue('5');

    expect(sampleOf(wrapper)).toEqual([
      ['2026-03-05 10:00:00', 'Bakery, Main St', '-12.50'],
      ['2026-03-06 10:00:00', 'Employer', '1250.00'],
      ['2026-03-07 10:00:00', 'Coffee', '-3.00'],
    ]);
  });

  it('reads a Windows-1252 file as the API does', async () => {
    // "Libellé" with é as the single byte 0xE9.
    const header = Uint8Array.of(
      ...[...'Date;Libell'].map((c) => c.charCodeAt(0)),
      0xe9,
      0x3b,
      0x41,
    );
    const wrapper = mount(ImportCsvMapping, {
      ...withGlobalPlugins(),
      props: { file: new File([header], 'bank.csv'), accountId: 'a1', disabled: false },
    });
    await flushPromises();

    expect(
      wrapper.findAll('[data-testid="import-csv-labelColumn"] option').map((o) => o.text()),
    ).toEqual(['Date', 'Libellé', 'A']);
  });

  it('numbers the columns when the first row is no header, and shows it as a row', async () => {
    const wrapper = await mountMapping('05/03/2026;Bakery;-12,50\n');

    expect(
      wrapper.findAll('[data-testid="import-csv-labelColumn"] option').map((o) => o.text()),
    ).toEqual(['Column 1', 'Column 2', 'Column 3']);
    expect(
      (wrapper.get('[data-testid="import-csv-hasHeader"]').element as HTMLInputElement).checked,
    ).toBe(false);
    expect(sampleOf(wrapper)).toEqual([['05/03/2026', 'Bakery', '-12,50']]);
  });

  it('sends the mapping chosen and remembers it for the account', async () => {
    const wrapper = await mountMapping();
    await wrapper.get('[data-testid="import-csv-dateColumn"]').setValue('2');
    await wrapper.get('[data-testid="import-csv-labelColumn"]').setValue('4');
    await wrapper.get('[data-testid="import-csv-amountColumn"]').setValue('5');

    await wrapper.get('form').trigger('submit');

    const expected: CsvMapping = {
      dateColumn: 2,
      labelColumn: 4,
      amountColumn: 5,
      delimiter: ',',
      hasHeader: true,
      dateFormat: 'YYYY-MM-DD',
      decimalMark: '.',
    };
    expect(wrapper.emitted('submit')).toEqual([[expected]]);
    expect(storedMapping('a1')).toEqual(expected);
    expect(storedMapping('a2')).toBeNull();
  });

  it("pre-fills the account's last mapping while the file has its columns", async () => {
    const last: CsvMapping = {
      dateColumn: 2,
      labelColumn: 4,
      amountColumn: 5,
      delimiter: ',',
      hasHeader: true,
      dateFormat: 'YYYY-MM-DD',
      decimalMark: '.',
    };
    storeMapping('a1', last);

    const wrapper = await mountMapping();
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('submit')).toEqual([[last]]);

    const narrow = await mountMapping('Date,Label,Amount\n2026-03-05,Bakery,-1\n');
    expect(
      (narrow.get('[data-testid="import-csv-amountColumn"]').element as HTMLSelectElement).value,
    ).toBe('2');
  });

  it('reads the columns again with another delimiter, and holds back columns not in the file', async () => {
    const wrapper = await mountMapping('a;b;c\n1;2;3\n');
    await wrapper.get('[data-testid="import-csv-delimiter"]').setValue(',');

    expect(wrapper.findAll('[data-testid="import-csv-dateColumn"] option')).toHaveLength(1);
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'A column chosen is not in the file: choose another.',
    );
    expect(wrapper.get('[data-testid="import-csv-submit"]').attributes('disabled')).toBeDefined();
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('submit')).toBeUndefined();
  });

  it('labels every choice', async () => {
    const wrapper = await mountMapping();
    for (const select of wrapper.findAll('select')) {
      expect(wrapper.find(`label[for="${select.attributes('id')}"]`).exists()).toBe(true);
    }
  });

  it('lets the Member give up on the file', async () => {
    const wrapper = await mountMapping();
    await wrapper.get('[data-testid="import-csv-cancel"]').trigger('click');
    expect(wrapper.emitted('cancel')).toHaveLength(1);
  });
});
