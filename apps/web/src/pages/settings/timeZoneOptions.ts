export interface TimeZoneGroup {
  region: string;
  zones: { value: string; label: string }[];
}

// "+01:00" / "−03:00" at `now`: GMT offsets come back as "GMT+1",
// "GMT+5:30" or plain "GMT" from the longOffset name.
function offsetAt(zone: string, now: Date): string {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(now)
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(name);
  if (!match) return '+00:00';
  const [, sign, hours, minutes = '00'] = match;
  return `${sign === '-' ? '−' : '+'}${hours.padStart(2, '0')}:${minutes}`;
}

/**
 * The time zones as a member reads them: grouped by region, each named by
 * its city and its offset at `now` ("Paris (UTC+01:00)").
 */
export function timeZoneOptions(zones: readonly string[], now: Date): TimeZoneGroup[] {
  const groups = new Map<string, { value: string; label: string }[]>();
  for (const zone of zones) {
    const parts = zone.split('/');
    const region = parts.length > 1 ? parts[0] : 'UTC';
    const city = parts[parts.length - 1].replaceAll('_', ' ');
    const list = groups.get(region) ?? [];
    list.push({ value: zone, label: `${city} (UTC${offsetAt(zone, now)})` });
    groups.set(region, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([region, list]) => ({
      region,
      zones: list.sort((a, b) => a.label.localeCompare(b.label)),
    }));
}
