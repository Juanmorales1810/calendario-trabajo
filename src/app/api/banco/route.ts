import { NextRequest, NextResponse } from 'next/server';
import { getSaldo } from '@/lib/banco';
import { db } from '@/lib/db';
import { movimientoSchema } from '@/lib/schemas';
import { badRequest, getUser, unauthorized } from '@/lib/session';
import type { Banco, Movimiento } from '@/lib/types';
import { rangoDelMes } from '@/lib/work-entries';

const COLUMNS = 'id, fecha, tipo, minutos, nota';

export async function GET(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const rango = rangoDelMes(req.nextUrl.searchParams);
    if (!rango) return badRequest('Mes o año inválido');

    const [saldo, { rows: movimientos }] = await Promise.all([
        getSaldo(user.id),
        db.query<Movimiento>(
            `select ${COLUMNS} from banco_movimiento
             where "userId" = $1 and fecha >= $2 and fecha < $3
             order by fecha desc, "createdAt" desc`,
            [user.id, ...rango]
        ),
    ]);
    return NextResponse.json({ saldo, movimientos } satisfies Banco);
}

export async function POST(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const { data: d, error } = movimientoSchema.safeParse(await req.json().catch(() => null));
    if (error) return badRequest(error.issues[0].message);

    if (d.tipo === 'compensacion') {
        // A day with an entry already discounts its missing hours by itself.
        const { rowCount } = await db.query(
            `select 1 from work_entry where "userId" = $1 and fecha = $2`,
            [user.id, d.fecha]
        );
        if (rowCount) {
            return badRequest(
                'Ese día ya tiene un registro: las horas que faltan se descuentan solas.'
            );
        }
    }

    const { rows } = await db.query<Movimiento>(
        `insert into banco_movimiento ("userId", fecha, tipo, minutos, nota)
         values ($1, $2, $3, $4, $5) returning ${COLUMNS}`,
        [user.id, d.fecha, d.tipo, d.minutos, d.nota]
    );
    return NextResponse.json(rows[0], { status: 201 });
}
