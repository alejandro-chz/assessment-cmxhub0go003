import { prisma, EvaluationCycle } from '../db/prisma';
import { getCycleDeadlineUtc } from '../time/deadline';

export async function evaluateDueCycles(referenceTime?: Date): Promise<EvaluationCycle[]> {
  const now = referenceTime || new Date();
  const openCycles = await prisma.evaluationCycle.findMany({
    where: { status: 'OPEN' },
    include: { tenant: true },
  });

  const closedCycles: EvaluationCycle[] = [];

  for (const cycle of openCycles) {
    let deadlineUtc: Date;
    try {
      deadlineUtc = getCycleDeadlineUtc(cycle);
    } catch (error: any) {
      // Un ciclo con fecha mal formada no debe impedir el cierre de los demas.
      console.error(`[cycleEvaluator] ciclo ${cycle.id} omitido: ${error.message}`);
      continue;
    }

    if (now.getTime() >= deadlineUtc.getTime()) {
      const updated = await prisma.evaluationCycle.update({
        where: { id: cycle.id },
        data: { status: 'CLOSED' },
      });
      closedCycles.push(updated);
    }
  }

  return closedCycles;
}
