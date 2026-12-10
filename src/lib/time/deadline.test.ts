import { describe, it, expect } from 'vitest';
import { getCycleDeadlineUtc, localDeadlineToUtc, resolveTenantTimezone } from './deadline';

describe('resolveTenantTimezone', () => {
  it('uses the country default when there is no override', () => {
    expect(resolveTenantTimezone({ countryCode: 'MX', customTimezone: null })).toBe('America/Mexico_City');
    expect(resolveTenantTimezone({ countryCode: 'cl', customTimezone: null })).toBe('America/Santiago');
  });

  it('prefers a valid customTimezone override', () => {
    expect(resolveTenantTimezone({ countryCode: 'MX', customTimezone: 'UTC' })).toBe('UTC');
  });

  it('falls back to the country default when the override is invalid', () => {
    expect(resolveTenantTimezone({ countryCode: 'CL', customTimezone: 'Mars/Olympus' })).toBe('America/Santiago');
  });

  it('falls back to UTC for unknown countries or missing tenant', () => {
    expect(resolveTenantTimezone({ countryCode: 'XX', customTimezone: null })).toBe('UTC');
    expect(resolveTenantTimezone(undefined)).toBe('UTC');
  });
});

describe('localDeadlineToUtc', () => {
  it('Mexico (UTC-6, no DST since 2022): 23:59 local -> 05:59Z next day', () => {
    expect(localDeadlineToUtc('2026-03-03T23:59:00', 'America/Mexico_City').toISOString()).toBe(
      '2026-03-04T05:59:00.000Z'
    );
  });

  it('Chile in southern summer (UTC-3): 23:59 local -> 02:59Z next day', () => {
    expect(localDeadlineToUtc('2026-03-04T23:59:00', 'America/Santiago').toISOString()).toBe(
      '2026-03-05T02:59:00.000Z'
    );
  });

  it('Chile in southern winter (UTC-4): 23:59 local -> 03:59Z next day', () => {
    expect(localDeadlineToUtc('2026-07-15T23:59:00', 'America/Santiago').toISOString()).toBe(
      '2026-07-16T03:59:00.000Z'
    );
  });

  it('UK in winter (UTC+0) and summer (UTC+1)', () => {
    expect(localDeadlineToUtc('2026-02-28T23:59:00', 'Europe/London').toISOString()).toBe(
      '2026-02-28T23:59:00.000Z'
    );
    expect(localDeadlineToUtc('2026-07-15T23:59:00', 'Europe/London').toISOString()).toBe(
      '2026-07-15T22:59:00.000Z'
    );
  });

  it('accepts deadlines without seconds', () => {
    expect(localDeadlineToUtc('2026-03-03T23:59', 'America/Mexico_City').toISOString()).toBe(
      '2026-03-04T05:59:00.000Z'
    );
  });

  it('treats strings with an explicit offset as absolute instants', () => {
    expect(localDeadlineToUtc('2026-03-03T23:59:00Z', 'America/Mexico_City').toISOString()).toBe(
      '2026-03-03T23:59:00.000Z'
    );
    expect(localDeadlineToUtc('2026-03-03T23:59:00-03:00', 'UTC').toISOString()).toBe(
      '2026-03-04T02:59:00.000Z'
    );
  });

  it('rejects malformed deadlines', () => {
    expect(() => localDeadlineToUtc('03/03/2026 23:59', 'UTC')).toThrow('INVALID_DEADLINE');
  });
});

describe('getCycleDeadlineUtc', () => {
  it('reproduces the incident: deadlines are no longer read as UTC', () => {
    const mx = getCycleDeadlineUtc({
      deadlineLocal: '2026-03-03T23:59:00',
      tenant: { countryCode: 'MX', customTimezone: null },
    });
    // Before the fix this resolved to 2026-03-03T23:59Z (17:59 in CDMX).
    expect(mx.toISOString()).toBe('2026-03-04T05:59:00.000Z');
  });
});
