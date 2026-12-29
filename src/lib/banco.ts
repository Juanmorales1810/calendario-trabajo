import { db } from '@/lib/db';

/**
 * Time bank balance in minutes. Always derived from entries + movements, never stored,
 * so it cannot drift. Entry part mirrors saldoDelDia() in time-utils.ts.
 */
export async function getSaldo(userId: string): Promise<number> {
    const { rows } = await db.query<{ saldo: number }>(
        `select (
            coalesce((
                select sum("horasTurno" + "horasTurno2" - "horasLaborales")
                from work_entry
                where "userId" = $1 and salida <> '' and (entrada2 = '' or salida2 <> '')
            ), 0)
            + coalesce((select sum(minutos) from banco_movimiento where "userId" = $1), 0)
        )::int as saldo`,
        [userId]
    );
    return rows[0].saldo;
}

/** A compensated day already left the bank: also clocking it would count it twice. */
export async function tieneCompensacion(userId: string, fecha: string): Promise<boolean> {
    const { rowCount } = await db.query(
        `select 1 from banco_movimiento
         where "userId" = $1 and fecha = $2 and tipo = 'compensacion' limit 1`,
        [userId, fecha]
    );
    return !!rowCount;
}

export const ERROR_DIA_COMPENSADO =
    'Ese día tiene horas compensadas del banco. Eliminá ese movimiento para registrar horas.';
