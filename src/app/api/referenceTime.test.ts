import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { POST as submitEvaluation } from './submissions/route';
import { POST as grantExtension } from './cycles/extension/route';
import { POST as sweepCycles } from './cycles/sweep/route';

const SERVER_NOW = new Date('2026-03-05T12:00:00Z');

function jsonRequest(body: unknown): Request {
  return new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('API routes ignore client-supplied referenceTime', () => {
  beforeEach(async () => {
    prisma.$reset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SERVER_NOW);
    await prisma.tenant.create({
      data: { id: 't-mx', name: 'Grupo Textil Bajio', countryCode: 'MX', customTimezone: null },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('POST /api/submissions rejects an expired cycle even if the client sends a past referenceTime', async () => {
    // Vence 2026-03-03 23:59 CDMX = 2026-03-04T05:59Z, antes de SERVER_NOW.
    await prisma.evaluationCycle.create({
      data: { id: 'c-mx', tenantId: 't-mx', title: 'Anual', status: 'OPEN', deadlineLocal: '2026-03-03T23:59:00' },
    });

    const res = await submitEvaluation(
      jsonRequest({
        cycleId: 'c-mx',
        employeeId: 'emp-1',
        evaluatorId: 'mgr-1',
        answers: { score: 90 },
        referenceTime: '2026-03-01T00:00:00Z',
      })
    );

    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('CYCLE_EXPIRED');
    expect(await prisma.evaluationSubmission.findMany({ where: { cycleId: 'c-mx' } })).toHaveLength(0);
  });

  it('POST /api/cycles/extension computes the window from server time, not a client referenceTime', async () => {
    await prisma.evaluationCycle.create({
      data: { id: 'c-closed', tenantId: 't-mx', title: 'Anual', status: 'CLOSED', deadlineLocal: '2026-03-03T23:59:00' },
    });

    const res = await grantExtension(
      jsonRequest({ cycleId: 'c-closed', hours: 24, referenceTime: '2027-01-01T00:00:00Z' })
    );

    expect(res.status).toBe(200);
    const cycle = await prisma.evaluationCycle.findUnique({ where: { id: 'c-closed' } });
    expect(cycle?.extensionUntilUtc?.toISOString()).toBe('2026-03-06T12:00:00.000Z');
    expect(cycle?.status).toBe('CLOSED');
  });

  it('POST /api/cycles/sweep does not close open cycles early when the client sends a future referenceTime', async () => {
    // Vence 2026-03-05 23:59 CDMX = 2026-03-06T05:59Z, despues de SERVER_NOW.
    await prisma.evaluationCycle.create({
      data: { id: 'c-open', tenantId: 't-mx', title: 'Anual', status: 'OPEN', deadlineLocal: '2026-03-05T23:59:00' },
    });

    // Next le pasa el Request a la ruta aunque no lo declare; el test hace lo mismo.
    const sweepWithRequest = sweepCycles as unknown as (req: Request) => Promise<Response>;
    const res = await sweepWithRequest(jsonRequest({ referenceTime: '2027-01-01T00:00:00Z' }));

    expect(res.status).toBe(200);
    expect((await res.json()).closedCycles).toHaveLength(0);
    const cycle = await prisma.evaluationCycle.findUnique({ where: { id: 'c-open' } });
    expect(cycle?.status).toBe('OPEN');
  });
});
