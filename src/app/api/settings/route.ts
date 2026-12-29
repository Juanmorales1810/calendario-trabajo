import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { settingsSchema } from '@/lib/schemas';
import { badRequest, getUser, unauthorized } from '@/lib/session';
import { getSettings } from '@/lib/settings';

export async function GET() {
    const user = await getUser();
    if (!user) return unauthorized();
    return NextResponse.json(await getSettings(user.id));
}

export async function PUT(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const { data, error } = settingsSchema.safeParse(await req.json().catch(() => null));
    if (error) return badRequest(error.issues[0].message);

    await db.query(
        `insert into user_settings ("userId", "salarioMensual", "horasJornada", "trabajaSabados", moneda)
         values ($1, $2, $3, $4, $5)
         on conflict ("userId") do update set
            "salarioMensual" = excluded."salarioMensual",
            "horasJornada" = excluded."horasJornada",
            "trabajaSabados" = excluded."trabajaSabados",
            moneda = excluded.moneda,
            "updatedAt" = now()`,
        [user.id, data.salarioMensual, data.horasJornada, data.trabajaSabados, data.moneda]
    );
    return NextResponse.json(data);
}
