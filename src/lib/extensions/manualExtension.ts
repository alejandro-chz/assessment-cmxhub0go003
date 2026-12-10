import { prisma, EvaluationCycle } from '../db/prisma';

export const MAX_EXTENSION_HOURS = 24;

/**
 * Habilita una ventana de gracia manual sobre un ciclo ya CLOSED.
 * - Nunca cambia el estado (CLOSED -> OPEN dispara la liquidacion de bonos en Ruby 3).
 * - Maximo 24 h desde que Operaciones la habilita.
 * - Solo permite enviar formularios pendientes; los ya enviados no se modifican.
 */
export async function grantManualExtension(
  cycleId: string,
  hours: number = MAX_EXTENSION_HOURS,
  referenceTime?: Date
): Promise<EvaluationCycle> {
  const now = referenceTime || new Date();
  if (!Number.isFinite(hours) || hours <= 0 || hours > MAX_EXTENSION_HOURS) {
    throw new Error('INVALID_EXTENSION_HOURS');
  }

  const cycle = await prisma.evaluationCycle.findUnique({ where: { id: cycleId } });
  if (!cycle) {
    throw new Error('CYCLE_NOT_FOUND');
  }
  if (cycle.status !== 'CLOSED') {
    throw new Error('CYCLE_NOT_CLOSED');
  }

  return prisma.evaluationCycle.update({
    where: { id: cycleId },
    data: { extensionUntilUtc: new Date(now.getTime() + hours * 60 * 60 * 1000) },
  });
}
