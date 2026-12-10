# Nota técnica: cierres anticipados de ciclos en México y Chile

**Rama:** `fix/deadline-timezones` · **Issues:** #42, #45 · **Tests:** 36/36 en verde, `tsc --noEmit` sin errores

## 1. Causa raíz
Cada ciclo guarda su fecha límite como hora local sin zona (`deadlineLocal = "2026-03-03T23:59:00"`). El cierre por lotes (`cycleEvaluator`), la validación de envíos (`submissionGuard`) y el contador del resumen (`cycleSummary`) le agregaban una `Z` antes de convertirla. Eso convierte "23:59 hora local" en "23:59 UTC". Cada organización cerraba antes tantas horas como su desfase con UTC:

| Cuenta | Desfase | Cierre real | Reporte |
|---|---|---|---|
| Grupo Textil Bajío (MX) | UTC-6 | 17:59 local | Coincide |
| Minera Andina Sur (CL, verano) | UTC-3 | 20:59 local | Coincide |
| 18 cuentas UK (febrero) | UTC+0 | 23:59 local | Sin incidentes: el error no se ve |

El mismo error explica el 409 `CYCLE_EXPIRED` a las 19:15 en México (#42) y el contador en 0 a las 21:00 en Santiago (#45). El panel `/cycles` sí resolvía la zona horaria, y por eso mostraba OPEN.

## 2. Cuándo y por qué empezó
El **martes 24 de febrero** se apagó el worker en Ruby 3 y el microservicio en Node pasó a cerrar el 100% de los ciclos. La lógica de zona horaria del worker no se migró. La primera semana solo vencieron lotes de Londres (UTC+0), así que nadie lo notó hasta los cierres en México y Chile del 3 y 4 de marzo.

## 3. Corrección
- **Una sola regla de vencimiento** (`src/lib/time/deadline.ts`) que usan los tres módulos. La zona se resuelve así: `customTimezone` de la subcuenta, si es válida; si no, la zona por defecto del país; como último recurso, UTC. Respeta el horario de verano y no agrega dependencias.
- **Aislamiento por ciclo:** si un ciclo tiene la fecha mal formada, se registra en el log y se omite, sin bloquear el cierre de los demás.
- **La hora la pone el servidor:** `/api/submissions`, `/api/cycles/extension` y `/api/cycles/sweep` ya no aceptan `referenceTime` en el body. Antes, con una fecha pasada se podían enviar formularios en ciclos vencidos; con una fecha futura se estiraba la extensión más allá de 24 h o se cerraban antes de tiempo todos los ciclos abiertos (el mismo síntoma del incidente). Hay tests de ruta que cubren los tres casos.
- **Cuentas que hoy funcionan:** hay tests de regresión que fijan el cierre a las 23:59 locales para CO, PE, AR, ES, GB, MX y CL. Para Bogotá, Lima y Buenos Aires el parche es una corrección, no un riesgo: sin él, sus cierres de esta noche también se adelantarían (5, 5 y 3 h). Madrid pasa a cerrar a su hora correcta, 1 h antes que con el bug.

## 4. Criterio para las cuentas afectadas
- **No se reabre ni se recrea ningún ciclo desde el código.** Pasar de CLOSED a OPEN dispara la liquidación de bonos variables en Ruby 3.
- **Extensión manual de gracia** (`POST /api/cycles/extension`): Operaciones la habilita por ciclo, con un máximo de 24 h. El ciclo **sigue CLOSED**. Durante la ventana solo se aceptan formularios que nunca se enviaron. Las evaluaciones ya enviadas no se pueden modificar ni duplicar (409 `ALREADY_SUBMITTED`). Al vencer, se vuelve a rechazar todo.
- **Alcance:** solo las **7 compañías afectadas que no han exportado nómina**. Las que ya exportaron quedan fuera, para no alterar una nómina ya cerrada.
- **Tipos de cliente:**
  - Subcuenta con `customTimezone` válida: se usa esa zona.
  - Sin zona: se usa la zona por defecto del país.
  - País sin configurar: UTC, con riesgo explícito.

## 5. Pendientes y riesgos a confirmar
1. **Si alguna de las 23 cuentas que vencen esta noche tiene `customTimezone`:** su hora de cierre cambia con el parche (Ignacio / datos).
2. **Hora de despliegue:** antes de las 18:59 de Bogotá, o esos cierres se adelantan.
3. **Si Ruby 3 lee respuestas que llegan después del cierre** para recalcular algo.
4. **Lo que no cubre la V1:** durante la extensión, el panel y el contador siguen mostrando CLOSED.
5. **Autenticación de `/api/cycles/extension`:** la ruta es de uso exclusivo de Operaciones, pero todavía no verifica quién la llama. Falta definir cómo se identifica a Operaciones en el servicio.

## 6. Prevención
- Guardar también la fecha límite en UTC al crear el ciclo (cambio de esquema).
- Que `/cycles` use la misma regla.
- Pruebas de cierre por zona horaria obligatorias en futuras migraciones de jobs.
- Alerta si un ciclo cierra más de 5 min antes o después de su hora local.
