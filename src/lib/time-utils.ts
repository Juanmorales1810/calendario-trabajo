import type { Movimiento, TipoMovimiento, WorkEntry } from '@/lib/types';

/**
 * Parses a time string "HH:MM" into total minutes.
 */
export function timeToMinutes(time: string): number {
    if (!time) return 0;
    const [hours, minutes] = time.split(':').map(Number);
    return (hours || 0) * 60 + (minutes || 0);
}

/**
 * Converts minutes to "HH:MM" display string.
 */
export function minutesToDisplay(totalMinutes: number): string {
    if (totalMinutes <= 0) return '0:00';
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return `${hours}:${mins.toString().padStart(2, '0')}`;
}

/**
 * Same as minutesToDisplay, with sign: "+1:30", "−0:45", "0:00".
 */
export function saldoToDisplay(minutes: number): string {
    const sign = minutes > 0 ? '+' : minutes < 0 ? '−' : '';
    return sign + minutesToDisplay(Math.abs(minutes));
}

/**
 * Minutes between two time strings. An exit earlier than the entry is a night shift
 * that ended the next day.
 */
export function calculateTimeDiff(entrada: string, salida: string): number {
    if (!entrada || !salida) return 0;
    return (timeToMinutes(salida) - timeToMinutes(entrada) + 24 * 60) % (24 * 60);
}

/**
 * Local noon of a YYYY-MM-DD date. `new Date('YYYY-MM-DD')` is UTC midnight,
 * which is the previous day in Argentina.
 */
export function parseFecha(fecha: string): Date {
    return new Date(`${fecha}T12:00:00`);
}

/**
 * Formats a date to a local YYYY-MM-DD string.
 */
export function formatDate(date: Date): string {
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${mm}-${dd}`;
}

/**
 * Gets the day name in Spanish for a YYYY-MM-DD date.
 */
export function getDayName(fecha: string): string {
    return parseFecha(fecha).toLocaleDateString('es-ES', { weekday: 'long' });
}

/**
 * Minutes the user is expected to work on a date.
 * - domingo: 0 (everything is overtime)
 * - sábado: 4h if trabajaSabados, otherwise 0
 * - lunes a viernes: horasJornada
 */
export function jornadaDelDia(
    fecha: string,
    { horasJornada, trabajaSabados }: { horasJornada: number; trabajaSabados: boolean }
): number {
    const day = parseFecha(fecha).getDay();
    if (day === 0) return 0;
    if (day === 6) return trabajaSabados ? 4 * 60 : 0;
    return Math.round(horasJornada * 60);
}

/**
 * Derived minutes of an entry. The only place where overtime is calculated.
 */
export function calcularHoras(
    turnos: Pick<WorkEntry, 'entrada' | 'salida' | 'entrada2' | 'salida2'>,
    jornadaMinutes: number
) {
    const horasTurno = calculateTimeDiff(turnos.entrada, turnos.salida);
    const horasTurno2 = calculateTimeDiff(turnos.entrada2, turnos.salida2);
    return {
        horasTurno,
        horasTurno2,
        horasLaborales: jornadaMinutes,
        horasExtras: Math.max(0, horasTurno + horasTurno2 - jornadaMinutes),
    };
}

/** An entry only counts for the bank once every opened shift is closed. */
export function estaCerrado(
    e: Pick<WorkEntry, 'salida' | 'entrada2' | 'salida2'>
): boolean {
    return !!e.salida && (!e.entrada2 || !!e.salida2);
}

/**
 * What an entry adds to (or takes from) the time bank, in minutes.
 * Keep in sync with the balance query in src/lib/banco.ts.
 */
export function saldoDelDia(e: WorkEntry): number {
    return estaCerrado(e) ? e.horasTurno + e.horasTurno2 - e.horasLaborales : 0;
}

/**
 * Salary estimate with a time bank: missing hours are covered by the bank, and overtime
 * is only paid when it leaves the bank as a 'pago' movement.
 * Precio hora = salarioMensual / 176, sin multiplicador.
 */
export function calculateSalaryEstimate(
    salarioMensual: number,
    horasJornada: number,
    normalesMinutes: number, // expected minutes of worked days + compensated days
    pagadasMinutes: number // minutes paid out of the bank
) {
    const HORAS_LABORALES_MES = 176;
    const salarioHora = salarioMensual / HORAS_LABORALES_MES;
    const salarioBase = (normalesMinutes / 60) * salarioHora;
    const pagoExtras = (pagadasMinutes / 60) * salarioHora;
    const round = (n: number) => Math.round(n * 100) / 100;

    return {
        salarioDiario: round(salarioHora * horasJornada),
        salarioHora: round(salarioHora),
        salarioBase: round(salarioBase),
        pagoExtras: round(pagoExtras),
        totalEstimado: round(salarioBase + pagoExtras),
    };
}

/** Minutes that left the bank through movements of a type, as a positive number. */
export function sumaPorTipo(movimientos: Movimiento[], tipo: TipoMovimiento): number {
    return movimientos.reduce((sum, m) => (m.tipo === tipo ? sum - m.minutos : sum), 0);
}
