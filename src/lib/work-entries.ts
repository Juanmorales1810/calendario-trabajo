/** Columns the API returns for a work entry (see WorkEntry in types.ts). */
export const ENTRY_COLUMNS = `id, fecha, entrada, salida, entrada2, salida2, "horasTurno",
    "horasTurno2", "horasLaborales", "horasExtras", ubicacion, observaciones`;

/** Inclusive-exclusive date range of a month, from ?mes=&anio= params. */
export function rangoDelMes(params: URLSearchParams): [string, string] | null {
    const mes = Number(params.get('mes'));
    const anio = Number(params.get('anio'));
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) return null;
    if (!Number.isInteger(anio) || anio < 1970 || anio > 9998) return null;
    const first = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}-01`;
    return [first(anio, mes), mes === 12 ? first(anio + 1, 1) : first(anio, mes + 1)];
}
