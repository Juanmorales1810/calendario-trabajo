import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ERROR_DIA_COMPENSADO, tieneCompensacion } from '@/lib/banco';
import { db, isUniqueViolation } from '@/lib/db';
import { workEntrySchema } from '@/lib/schemas';
import { badRequest, getUser, notFound, unauthorized } from '@/lib/session';
import { getSettings } from '@/lib/settings';
import { calcularHoras, jornadaDelDia } from '@/lib/time-utils';
import type { WorkEntry } from '@/lib/types';
import { ENTRY_COLUMNS } from '@/lib/work-entries';

type Context = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, { params }: Context) {
    const [user, { id }] = await Promise.all([getUser(), params]);
    if (!user) return unauthorized();
    if (!z.guid().safeParse(id).success) return notFound();
    const { data: d, error } = workEntrySchema.safeParse(await req.json().catch(() => null));
    if (error) return badRequest(error.issues[0].message);

    const [settings, compensado, { rows: actuales }] = await Promise.all([
        getSettings(user.id),
        tieneCompensacion(user.id, d.fecha),
        db.query<WorkEntry>(
            `select ${ENTRY_COLUMNS} from work_entry where id = $1 and "userId" = $2`,
            [id, user.id]
        ),
    ]);
    const actual = actuales[0];
    if (!actual) return notFound();
    if (compensado) return badRequest(ERROR_DIA_COMPENSADO);

    // Same day keeps the workday it was recorded with: changing settings must not rewrite history.
    const jornada =
        actual.fecha === d.fecha ? actual.horasLaborales : jornadaDelDia(d.fecha, settings);
    const h = calcularHoras(d, jornada);

    try {
        const { rows } = await db.query(
            `update work_entry set fecha = $3, entrada = $4, salida = $5, entrada2 = $6, salida2 = $7,
                "horasTurno" = $8, "horasTurno2" = $9, "horasLaborales" = $10, "horasExtras" = $11,
                ubicacion = $12, observaciones = $13, "updatedAt" = now()
             where id = $1 and "userId" = $2 returning ${ENTRY_COLUMNS}`,
            [
                id, user.id, d.fecha, d.entrada, d.salida, d.entrada2, d.salida2, h.horasTurno,
                h.horasTurno2, h.horasLaborales, h.horasExtras, d.ubicacion, d.observaciones,
            ]
        );
        return rows[0] ? NextResponse.json(rows[0]) : notFound();
    } catch (err) {
        if (isUniqueViolation(err)) return badRequest('Ya hay un registro para esa fecha');
        throw err;
    }
}

export async function DELETE(_req: NextRequest, { params }: Context) {
    const [user, { id }] = await Promise.all([getUser(), params]);
    if (!user) return unauthorized();
    if (!z.guid().safeParse(id).success) return notFound();

    const { rowCount } = await db.query(`delete from work_entry where id = $1 and "userId" = $2`, [
        id,
        user.id,
    ]);
    return rowCount ? NextResponse.json({ ok: true }) : notFound();
}
