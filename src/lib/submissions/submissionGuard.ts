import { prisma, EvaluationSubmission } from '../db/prisma';
import { getCycleDeadlineUtc } from '../time/deadline';

export interface CreateSubmissionInput {
  cycleId: string;
  employeeId: string;
  evaluatorId: string;
  answers: Record<string, any>;
}

export async function validateAndCreateSubmission(
  input: CreateSubmissionInput,
  referenceTime?: Date
): Promise<EvaluationSubmission> {
  const now = referenceTime || new Date();
  const cycle = await prisma.evaluationCycle.findUnique({
    where: { id: input.cycleId },
    include: { tenant: true },
  });

  if (!cycle) {
    throw new Error('CYCLE_NOT_FOUND');
  }

  if (cycle.status === 'CLOSED') {
    // Extension manual (Operaciones): el ciclo sigue CLOSED para no disparar
    // la liquidacion de bonos; solo se aceptan formularios que nunca se enviaron.
    const extension = cycle.extensionUntilUtc;
    if (!extension || now.getTime() >= extension.getTime()) {
      throw new Error('CYCLE_EXPIRED');
    }
    const previous = await prisma.evaluationSubmission.findMany({ where: { cycleId: input.cycleId } });
    const alreadySubmitted = previous.some(
      (s) => s.employeeId === input.employeeId && s.evaluatorId === input.evaluatorId
    );
    if (alreadySubmitted) {
      throw new Error('ALREADY_SUBMITTED');
    }
    return prisma.evaluationSubmission.create({
      data: {
        cycleId: input.cycleId,
        employeeId: input.employeeId,
        evaluatorId: input.evaluatorId,
        answersJson: JSON.stringify(input.answers),
        submittedAt: now,
      },
    });
  }

  const deadlineUtc = getCycleDeadlineUtc(cycle);
  if (now.getTime() >= deadlineUtc.getTime()) {
    throw new Error('CYCLE_EXPIRED');
  }

  return prisma.evaluationSubmission.create({
    data: {
      cycleId: input.cycleId,
      employeeId: input.employeeId,
      evaluatorId: input.evaluatorId,
      answersJson: JSON.stringify(input.answers),
      submittedAt: now,
    },
  });
}
