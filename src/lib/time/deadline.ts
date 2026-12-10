import type { Tenant } from '../db/prisma';
import { getCountryDefaultTimezone } from '../tenants/countryConfig';

const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const EXPLICIT_OFFSET_RE = /(Z|[+-]\d{2}:?\d{2})$/i;

export function isValidTimezone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Timezone in which a tenant's deadlines are expressed:
 * a valid customTimezone override, otherwise the country default (UTC as last resort).
 */
export function resolveTenantTimezone(
  tenant?: Pick<Tenant, 'countryCode' | 'customTimezone'> | null
): string {
  const custom = tenant?.customTimezone?.trim();
  if (custom && isValidTimezone(custom)) {
    return custom;
  }
  return getCountryDefaultTimezone(tenant?.countryCode ?? '');
}

/** Offset (ms) of `timeZone` relative to UTC at the given instant. */
function getTimezoneOffsetMs(timeZone: string, instantMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs));

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);

  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * Converts a wall-clock deadline (e.g. "2026-03-03T23:59:00") in `timeZone`
 * to the real UTC instant, honoring daylight saving time.
 * Strings that already carry an offset ("...Z", "...-03:00") are taken as absolute.
 */
export function localDeadlineToUtc(deadlineLocal: string, timeZone: string): Date {
  const value = deadlineLocal.trim();

  if (EXPLICIT_OFFSET_RE.test(value)) {
    const absolute = new Date(value);
    if (Number.isNaN(absolute.getTime())) {
      throw new Error(`INVALID_DEADLINE: ${deadlineLocal}`);
    }
    return absolute;
  }

  const match = LOCAL_DATETIME_RE.exec(value);
  if (!match) {
    throw new Error(`INVALID_DEADLINE: ${deadlineLocal}`);
  }

  const [, y, mo, d, h, mi, s] = match;
  const wallClockAsUtc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));

  // First guess using the offset at the wall-clock instant, then correct once
  // in case that guess crossed a DST transition.
  const firstOffset = getTimezoneOffsetMs(timeZone, wallClockAsUtc);
  let utcMs = wallClockAsUtc - firstOffset;
  const secondOffset = getTimezoneOffsetMs(timeZone, utcMs);
  if (secondOffset !== firstOffset) {
    utcMs = wallClockAsUtc - secondOffset;
  }

  return new Date(utcMs);
}

/** UTC instant at which a cycle's deadline expires for its tenant. */
export function getCycleDeadlineUtc(cycle: {
  deadlineLocal: string;
  tenant?: Pick<Tenant, 'countryCode' | 'customTimezone'> | null;
}): Date {
  return localDeadlineToUtc(cycle.deadlineLocal, resolveTenantTimezone(cycle.tenant));
}
