import { NextResponse } from 'next/server';
import { evaluateDueCycles } from '@/lib/scheduler/cycleEvaluator';

export async function POST() {
  try {
    // No se acepta referenceTime del cliente: el cierre se evalua siempre con la hora del servidor.
    const closed = await evaluateDueCycles();
    return NextResponse.json({ success: true, closedCycles: closed });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
