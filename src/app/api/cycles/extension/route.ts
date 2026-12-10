import { NextResponse } from 'next/server';
import { grantManualExtension } from '@/lib/extensions/manualExtension';

// Uso exclusivo de Operaciones: extension manual sobre ciclos ya cerrados.
export async function POST(request: Request) {
  try {
    const body = await request.json();
    // referenceTime del cliente se ignora: la ventana se calcula siempre desde la hora del servidor.
    const { cycleId, hours } = body;
    if (!cycleId) {
      return NextResponse.json({ error: 'PARAMETROS_FALTANTES' }, { status: 400 });
    }
    const cycle = await grantManualExtension(cycleId, hours ?? undefined);
    return NextResponse.json({ success: true, cycle });
  } catch (error: any) {
    const status =
      error.message === 'CYCLE_NOT_FOUND' ? 404 :
      error.message === 'CYCLE_NOT_CLOSED' || error.message === 'INVALID_EXTENSION_HOURS' ? 409 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}
