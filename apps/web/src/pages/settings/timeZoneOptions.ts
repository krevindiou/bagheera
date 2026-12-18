export interface TimeZoneGroup {
  region: string;
  zones: { value: string; label: string }[];
}

// "+01:00" / "−03:00" at `now`, from the zone's longOffset name. Null for a zone this
// browser doesn't know (a stored one its ICU predates).
function offsetAt(zone: string, now: Date): string | null {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' });
  } catch {
    return null;
  }
  const name = format.formatToParts(now).find((part) => part.type === 'timeZoneName')!.value;
  // longOffset reads "GMT±HH:MM", or plain "GMT" at zero.
  return (name.slice(3) || '+00:00').replace('-', '\u2212');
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
    const offset = offsetAt(zone, now);
    list.push({ value: zone, label: offset === null ? city : `${city} (UTC${offset})` });
    groups.set(region, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([region, list]) => ({
      region,
      zones: list.sort((a, b) => a.label.localeCompare(b.label)),
    }));
}
