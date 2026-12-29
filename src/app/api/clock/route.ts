import { after, NextRequest, NextResponse } from 'next/server';
import { ERROR_DIA_COMPENSADO, tieneCompensacion } from '@/lib/banco';
import { db, isUniqueViolation } from '@/lib/db';
import { sendPushToUser } from '@/lib/push';
import { clockSchema } from '@/lib/schemas';
import { badRequest, getUser, unauthorized } from '@/lib/session';
import { getSettings } from '@/lib/settings';
import {
    calcularHoras,
    estaCerrado,
    formatDate,
    jornadaDelDia,
    parseFecha,
    timeToMinutes,
} from '@/lib/time-utils';
import type { WorkEntry } from '@/lib/types';
import { ENTRY_COLUMNS } from '@/lib/work-entries';

/** Fallback when the browser sends no date/time: the server clock is UTC. */
function ahoraEnArgentina() {
    const [fecha, hora] = new Date()
        .toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
        .split(' ');
    return { fecha, hora: hora.slice(0, 5) };
}

async function findEntry(userId: string, fecha: string): Promise<WorkEntry | undefined> {
    const { rows } = await db.query<WorkEntry>(
        `select ${ENTRY_COLUMNS} from work_entry where "userId" = $1 and fecha = $2`,
        [userId, fecha]
    );
    return rows[0];
}

/** Longest shift that can stay open past midnight; beyond it, the exit was forgotten. */
const MAX_TURNO_MIN = 16 * 60;

/** Entry the clock works on: today's, or yesterday's night shift that is still open. */
async function findClockEntry(userId: string, fecha: string, hora: string) {
    const hoy = await findEntry(userId, fecha);
    if (hoy) return hoy;
    const ayer = parseFecha(fecha);
    ayer.setDate(ayer.getDate() - 1);
    const previa = await findEntry(userId, formatDate(ayer));
    if (!previa || estaCerrado(previa)) return undefined;
    const abiertoDesde = timeToMinutes(previa.entrada2 || previa.entrada);
    return timeToMinutes(hora) + 24 * 60 - abiertoDesde <= MAX_TURNO_MIN ? previa : undefined;
}

function toClockState(e: WorkEntry | undefined) {
    if (!e) return { status: 'idle' };
    const status = !e.salida
        ? 'clocked-in'
        : !e.entrada2
          ? 'between-shifts'
          : !e.salida2
            ? 'clocked-in-2'
            : 'done';
    const { id: entryId, entrada, salida, entrada2, salida2 } = e;
    return { status, entrada, salida, entrada2, salida2, entryId };
}

// GET ?fecha=YYYY-MM-DD&hora=HH:MM: state of the day's entry so the UI knows what comes next
export async function GET(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const { searchParams } = req.nextUrl;
    const { data, error } = clockSchema.pick({ clientDate: true, clientTime: true }).safeParse({
        clientDate: searchParams.get('fecha') ?? undefined,
        clientTime: searchParams.get('hora') ?? undefined,
    });
    if (error) return badRequest('Fecha u hora inválida');
    const ahora = ahoraEnArgentina();
    const entry = await findClockEntry(
        user.id,
        data.clientDate ?? ahora.fecha,
        data.clientTime ?? ahora.hora
    );
    return NextResponse.json(toClockState(entry));
}

// POST: clock in/out
export async function POST(req: NextRequest) {
    const user = await getUser();
    if (!user) return unauthorized();
    const { data, error } = clockSchema.safeParse(await req.json().catch(() => null));
    if (error) return badRequest('Acción no válida');

    const ahora = ahoraEnArgentina();
    const fecha = data.clientDate ?? ahora.fecha;
    const hora = data.clientTime ?? ahora.hora;
    const entry = await findClockEntry(user.id, fecha, hora);

    if (data.action === 'clock-in') {
        if (entry) return badRequest('Ya fichaste entrada hoy');
        const [settings, compensado] = await Promise.all([
            getSettings(user.id),
            tieneCompensacion(user.id, fecha),
        ]);
        if (compensado) return badRequest(ERROR_DIA_COMPENSADO);
        try {
            const { rows } = await db.query<WorkEntry>(
                `insert into work_entry ("userId", fecha, entrada, "horasLaborales", ubicacion)
                 values ($1, $2, $3, $4, $5) returning ${ENTRY_COLUMNS}`,
                [user.id, fecha, hora, jornadaDelDia(fecha, settings), data.ubicacion || 'Oficina']
            );
            after(() =>
                sendPushToUser(user.id, {
                    title: 'Entrada registrada',
                    body: `Entrada registrada a las ${hora}. ¡Buen día!`,
                }).catch(() => {})
            );
            return NextResponse.json(toClockState(rows[0]));
        } catch (err) {
            if (isUniqueViolation(err)) return badRequest('Ya fichaste entrada hoy');
            throw err;
        }
    }

    const { status } = toClockState(entry);
    if (!entry) return badRequest('No hay fichaje de entrada para cerrar');
    if (data.action === 'clock-out' && status !== 'clocked-in')
        return badRequest('No hay fichaje de entrada para cerrar');
    if (data.action === 'clock-in-2' && status !== 'between-shifts')
        return badRequest('Primero debes completar el turno 1');
    if (data.action === 'clock-out-2' && status !== 'clocked-in-2')
        return badRequest('No hay fichaje de entrada 2 para cerrar');

    if (data.action === 'clock-out') entry.salida = hora;
    if (data.action === 'clock-in-2') entry.entrada2 = hora;
    if (data.action === 'clock-out-2') entry.salida2 = hora;
    const h = calcularHoras(entry, entry.horasLaborales);

    const { rows } = await db.query<WorkEntry>(
        `update work_entry set salida = $3, entrada2 = $4, salida2 = $5, "horasTurno" = $6,
            "horasTurno2" = $7, "horasExtras" = $8, "updatedAt" = now()
         where id = $1 and "userId" = $2 returning ${ENTRY_COLUMNS}`,
        [
            entry.id, user.id, entry.salida, entry.entrada2, entry.salida2, h.horasTurno,
            h.horasTurno2, h.horasExtras,
        ]
    );

    if (data.action === 'clock-out') {
        after(() =>
            sendPushToUser(user.id, {
                title: 'Salida registrada',
                body: `Salida a las ${hora}. Trabajaste ${Math.floor(h.horasTurno / 60)}h ${h.horasTurno % 60}m en el turno 1.`,
            }).catch(() => {})
        );
    }
    return NextResponse.json(toClockState(rows[0]));
}
