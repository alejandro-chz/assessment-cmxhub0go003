import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '../db/prisma';
import { grantManualExtension } from './manualExtension';
import { validateAndCreateSubmission } from '../submissions/submissionGuard';
import { evaluateDueCycles } from '../scheduler/cycleEvaluator';

const closedAt = new Date('2026-03-05T12:00:00Z');

async function seedClosedMxCycle() {
  await prisma.tenant.create({
    data: { id: 't-mx', name: 'Grupo Textil Bajio', countryCode: 'MX', customTimezone: null },
  });
  await prisma.evaluationCycle.create({
    data: { id: 'c-mx', tenantId: 't-mx', title: 'Anual', status: 'CLOSED', deadlineLocal: '2026-03-03T23:59:00' },
  });
  await prisma.evaluationSubmission.create({
    data: { cycleId: 'c-mx', employeeId: 'emp-1', evaluatorId: 'mgr-1', answersJson: '{"score":90}', submittedAt: new Date('2026-03-03T20:00:00Z') },
  });
}

const submit = (employeeId: string, at: Date) =>
  validateAndCreateSubmission({ cycleId: 'c-mx', employeeId, evaluatorId: 'mgr-1', answers: { score: 70 } }, at);

describe('manual 24h extension on CLOSED cycles', () => {
  beforeEach(() => prisma.$reset());

  it('accepts pending forms during the window without reopening the cycle', async () => {
    await seedClosedMxCycle();
    await grantManualExtension('c-mx', 24, closedAt);

    const sub = await submit('emp-2', new Date('2026-03-05T20:00:00Z'));
    expect(sub.employeeId).toBe('emp-2');

    const cycle = await prisma.evaluationCycle.findUnique({ where: { id: 'c-mx' } });
    expect(cycle?.status).toBe('CLOSED');
  });

  it('never overwrites or duplicates an evaluation already submitted', async () => {
    await seedClosedMxCycle();
    await grantManualExtension('c-mx', 24, closedAt);
    await expect(submit('emp-1', new Date('2026-03-05T20:00:00Z'))).rejects.toThrow('ALREADY_SUBMITTED');
    const subs = await prisma.evaluationSubmission.findMany({ where: { cycleId: 'c-mx' } });
    expect(subs.find((s) => s.employeeId === 'emp-1')?.answersJson).toBe('{"score":90}');
  });

  it('rejects submissions once the window expires', async () => {
    await seedClosedMxCycle();
    await grantManualExtension('c-mx', 24, closedAt);
    await expect(submit('emp-2', new Date('2026-03-06T12:00:00Z'))).rejects.toThrow('CYCLE_EXPIRED');
  });

  it('keeps rejecting CLOSED cycles that have no extension', async () => {
    await seedClosedMxCycle();
    await expect(submit('emp-2', new Date('2026-03-05T20:00:00Z'))).rejects.toThrow('CYCLE_EXPIRED');
  });

  it('caps the window at 24h and refuses to act on OPEN cycles', async () => {
    await seedClosedMxCycle();
    await expect(grantManualExtension('c-mx', 48, closedAt)).rejects.toThrow('INVALID_EXTENSION_HOURS');
    await prisma.evaluationCycle.create({
      data: { id: 'c-open', tenantId: 't-mx', title: 'Abierto', status: 'OPEN', deadlineLocal: '2026-03-10T23:59:00' },
    });
    await expect(grantManualExtension('c-open', 24, closedAt)).rejects.toThrow('CYCLE_NOT_CLOSED');
  });

  it('the scheduler never touches extended CLOSED cycles', async () => {
    await seedClosedMxCycle();
    await grantManualExtension('c-mx', 24, closedAt);
    const closed = await evaluateDueCycles(new Date('2026-03-05T20:00:00Z'));
    expect(closed).toHaveLength(0);
  });
});
