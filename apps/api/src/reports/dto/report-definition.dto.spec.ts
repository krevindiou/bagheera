// @Type() needs Reflect.getMetadata, which Nest loads at runtime but an
// isolated unit test doesn't.
import 'reflect-metadata';
import { FIELD_LIMITS } from '@bagheera/reference-data';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ReportDefinitionDto, ReportPreviewDto } from './report-definition.dto.js';

const UUID_V7 = '00000000-0000-7000-8000-000000000001';
const uuids = (count: number) =>
  Array.from({ length: count }, (_, i) => `00000000-0000-7000-8000-${String(i).padStart(12, '0')}`);

async function invalid(body: object): Promise<string[]> {
  const errors = await validate(plainToInstance(ReportPreviewDto, body));
  return errors.map((error) => error.property);
}

const total = { measure: 'expense', display: 'total', range: 'all_time' };

describe('ReportPreviewDto', () => {
  it('accepts a total without period or breakdown settings', async () => {
    expect(await invalid(total)).toEqual([]);
  });

  it('requires a period for a periodic or cumulative display only', async () => {
    expect(await invalid({ ...total, display: 'periodic' })).toEqual(['period']);
    expect(await invalid({ ...total, display: 'cumulative', period: 'week' })).toEqual(['period']);
    expect(await invalid({ ...total, display: 'periodic', period: 'quarter' })).toEqual([]);
  });

  it('requires a breakdown key and a limit within bounds for a breakdown', async () => {
    const breakdown = { ...total, display: 'breakdown' };
    expect(await invalid(breakdown)).toEqual(['breakdownBy', 'breakdownLimit']);
    expect(await invalid({ ...breakdown, breakdownBy: 'account', breakdownLimit: 0 })).toEqual([
      'breakdownLimit',
    ]);
    expect(await invalid({ ...breakdown, breakdownBy: 'account', breakdownLimit: 51 })).toEqual([
      'breakdownLimit',
    ]);
    expect(await invalid({ ...breakdown, breakdownBy: 'account', breakdownLimit: 8 })).toEqual([]);
  });

  it('refuses a breakdown of the net measure', async () => {
    const errors = await validate(
      plainToInstance(ReportPreviewDto, {
        ...total,
        measure: 'net',
        display: 'breakdown',
        breakdownBy: 'category',
        breakdownLimit: 8,
      }),
    );
    expect(errors.map((error) => [error.property, error.constraints])).toEqual([
      ['measure', { breakdownMeasure: 'A breakdown cannot show the net measure' }],
    ]);
    expect(await invalid({ ...total, measure: 'net' })).toEqual([]);
  });

  it('requires a start date for a custom range, and an end on or after it', async () => {
    expect(await invalid({ ...total, range: 'custom' })).toEqual(['dateFrom']);
    expect(await invalid({ ...total, range: 'custom', dateFrom: '2026-02-01' })).toEqual([]);
    expect(
      await invalid({ ...total, range: 'custom', dateFrom: '2026-02-01', dateTo: '2026-01-31' }),
    ).toEqual(['dateTo']);
    // A start date sent with another range is still checked.
    expect(await invalid({ ...total, dateFrom: 'soon' })).toEqual(['dateFrom']);
  });

  it('takes unique v7 UUIDs as accounts, up to the selection limit', async () => {
    expect(await invalid({ ...total, accountIds: ['not-a-uuid'] })).toEqual(['accountIds']);
    expect(await invalid({ ...total, accountIds: [UUID_V7, UUID_V7] })).toEqual(['accountIds']);
    const limit = FIELD_LIMITS.REPORT_ACCOUNT_SELECTION;
    expect(await invalid({ ...total, accountIds: uuids(limit) })).toEqual([]);
    expect(await invalid({ ...total, accountIds: uuids(limit + 1) })).toEqual(['accountIds']);
  });

  it('takes v7 UUIDs as categories', async () => {
    expect(await invalid({ ...total, categoryIds: [UUID_V7] })).toEqual([]);
    expect(await invalid({ ...total, categoryIds: ['nope'] })).toEqual(['categoryIds']);
  });
});

describe('ReportDefinitionDto', () => {
  it('requires a title', async () => {
    const errors = await validate(plainToInstance(ReportDefinitionDto, total));
    expect(errors.map((error) => error.property)).toEqual(['title']);
    const named = plainToInstance(ReportDefinitionDto, { ...total, title: 'Food', homepage: true });
    expect(await validate(named)).toEqual([]);
  });
});
