import { describe, expect, it } from 'vitest';
import { timeZoneOptions } from './timeZoneOptions';

const winter = new Date('2026-01-15T12:00:00Z');
const summer = new Date('2026-07-15T12:00:00Z');

describe('timeZoneOptions', () => {
  it('names each zone by its city and its offset at the given date', () => {
    const [europe] = timeZoneOptions(['Europe/Paris'], winter);
    expect(europe).toEqual({
      region: 'Europe',
      zones: [{ value: 'Europe/Paris', label: 'Paris (UTC+01:00)' }],
    });
    expect(timeZoneOptions(['Europe/Paris'], summer)[0].zones[0].label).toBe('Paris (UTC+02:00)');
  });

  it('takes the last part of a zone as its city, with spaces, and signs offsets', () => {
    const [america] = timeZoneOptions(['America/Argentina/Buenos_Aires'], winter);
    expect(america.zones[0].label).toBe('Buenos Aires (UTC−03:00)');
    expect(timeZoneOptions(['Asia/Kolkata'], winter)[0].zones[0].label).toBe('Kolkata (UTC+05:30)');
  });

  it('groups zones by region, regions and cities in order, a bare zone under UTC', () => {
    const groups = timeZoneOptions(
      ['Europe/Paris', 'UTC', 'America/New_York', 'Europe/Berlin'],
      winter,
    );
    expect(groups.map((g) => g.region)).toEqual(['America', 'Europe', 'UTC']);
    expect(groups[1].zones.map((z) => z.label)).toEqual([
      'Berlin (UTC+01:00)',
      'Paris (UTC+01:00)',
    ]);
    expect(groups[2].zones).toEqual([{ value: 'UTC', label: 'UTC (UTC+00:00)' }]);
  });

  it("names a zone this browser doesn't know by its own name rather than failing", () => {
    const groups = timeZoneOptions(['Europe/Paris', 'Mars/Olympus_Mons'], winter);
    expect(groups.find((g) => g.region === 'Mars')!.zones).toEqual([
      { value: 'Mars/Olympus_Mons', label: 'Olympus Mons' },
    ]);
  });
});
