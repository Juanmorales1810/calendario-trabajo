import { NextRequest, NextResponse } from 'next/server';
import { ERROR_DIA_COMPENSADO, tieneCompensacion } from '@/lib/banco';
import { db, isUniqueViolation } from '@/lib/db';
import { workEntrySchema } from '@/lib/schemas';
import { badRequest, getUser, unauthorized } from '@/lib/session';
import { getSettings } from '@/lib/settings';
import { calcularHoras, jornadaDelDia } from '@/lib/time-utils';
import { ENTRY_COLUMNS, rangoDelMes } from '@/lib/work-entries';

export async function GET(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const rango = rangoDelMes(req.nextUrl.searchParams);
    if (!rango) return badRequest('Mes o año inválido');

    const { rows } = await db.query(
        `select ${ENTRY_COLUMNS} from work_entry
         where "userId" = $1 and fecha >= $2 and fecha < $3 order by fecha desc`,
        [user.id, ...rango]
    );
    return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const { data: d, error } = workEntrySchema.safeParse(await req.json().catch(() => null));
    if (error) return badRequest(error.issues[0].message);

    const [settings, compensado] = await Promise.all([
        getSettings(user.id),
        tieneCompensacion(user.id, d.fecha),
    ]);
    if (compensado) return badRequest(ERROR_DIA_COMPENSADO);
    const h = calcularHoras(d, jornadaDelDia(d.fecha, settings));

    try {
        const { rows } = await db.query(
            `insert into work_entry ("userId", fecha, entrada, salida, entrada2, salida2, "horasTurno",
                "horasTurno2", "horasLaborales", "horasExtras", ubicacion, observaciones)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning ${ENTRY_COLUMNS}`,
            [
                user.id, d.fecha, d.entrada, d.salida, d.entrada2, d.salida2, h.horasTurno,
                h.horasTurno2, h.horasLaborales, h.horasExtras, d.ubicacion, d.observaciones,
            ]
        );
        return NextResponse.json(rows[0], { status: 201 });
    } catch (err) {
        if (isUniqueViolation(err)) return badRequest('Ya hay un registro para esa fecha');
        throw err;
    }
}
