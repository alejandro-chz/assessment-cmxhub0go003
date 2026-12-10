import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '../db/prisma';
import { evaluateDueCycles } from './cycleEvaluator';

// Cierres de esta noche (Bogota, Lima, Buenos Aires, Madrid) y casos del incidente:
// cada ciclo debe seguir OPEN un minuto antes de su 23:59 local y cerrar justo despues.
const cases = [
  { country: 'CO', deadline: '2026-03-05T23:59:00', justBefore: '2026-03-06T04:58:00Z', justAfter: '2026-03-06T04:59:00Z' },
  { country: 'PE', deadline: '2026-03-05T23:59:00', justBefore: '2026-03-06T04:58:00Z', justAfter: '2026-03-06T04:59:00Z' },
  { country: 'AR', deadline: '2026-03-05T23:59:00', justBefore: '2026-03-06T02:58:00Z', justAfter: '2026-03-06T02:59:00Z' },
  { country: 'ES', deadline: '2026-03-05T23:59:00', justBefore: '2026-03-05T22:58:00Z', justAfter: '2026-03-05T22:59:00Z' },
  { country: 'GB', deadline: '2026-02-28T23:59:00', justBefore: '2026-02-28T23:58:00Z', justAfter: '2026-02-28T23:59:00Z' },
  { country: 'MX', deadline: '2026-03-03T23:59:00', justBefore: '2026-03-04T05:58:00Z', justAfter: '2026-03-04T05:59:00Z' },
  { country: 'CL', deadline: '2026-03-04T23:59:00', justBefore: '2026-03-05T02:58:00Z', justAfter: '2026-03-05T02:59:00Z' },
];

describe('closure at exactly 23:59 local time per country', () => {
  beforeEach(() => prisma.$reset());

  for (const c of cases) {
    it(`${c.country}: open at 23:58 local, closed at 23:59 local`, async () => {
      await prisma.tenant.create({ data: { id: `t-${c.country}`, name: c.country, countryCode: c.country, customTimezone: null } });
      await prisma.evaluationCycle.create({
        data: { id: `c-${c.country}`, tenantId: `t-${c.country}`, title: 'x', status: 'OPEN', deadlineLocal: c.deadline },
      });
      expect(await evaluateDueCycles(new Date(c.justBefore))).toHaveLength(0);
      expect((await evaluateDueCycles(new Date(c.justAfter))).map((x) => x.id)).toEqual([`c-${c.country}`]);
    });
  }
});

describe('one malformed cycle does not block the sweep', () => {
  beforeEach(() => prisma.$reset());

  it('skips the malformed cycle and still closes the others', async () => {
    await prisma.tenant.create({ data: { id: 't-co', name: 'CO', countryCode: 'CO', customTimezone: null } });
    await prisma.evaluationCycle.create({
      data: { id: 'c-bad', tenantId: 't-co', title: 'x', status: 'OPEN', deadlineLocal: '05/03/2026 23:59' },
    });
    await prisma.evaluationCycle.create({
      data: { id: 'c-good', tenantId: 't-co', title: 'y', status: 'OPEN', deadlineLocal: '2026-03-05T23:59:00' },
    });
    const closed = await evaluateDueCycles(new Date('2026-03-06T05:00:00Z'));
    expect(closed.map((c) => c.id)).toEqual(['c-good']);
    const bad = await prisma.evaluationCycle.findUnique({ where: { id: 'c-bad' } });
    expect(bad?.status).toBe('OPEN');
  });
});
