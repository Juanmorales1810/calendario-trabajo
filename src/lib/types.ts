export interface WorkEntry {
    id: string;
    fecha: string; // YYYY-MM-DD
    entrada: string;
    salida: string;
    entrada2: string;
    salida2: string;
    horasTurno: number; // minutes
    horasTurno2: number; // minutes
    horasLaborales: number; // minutes expected that day
    horasExtras: number; // minutes
    ubicacion: string;
    observaciones: string;
}

export interface UserSettings {
    salarioMensual: number;
    horasJornada: number;
    trabajaSabados: boolean;
    moneda: string;
}

export type TipoMovimiento = 'compensacion' | 'pago' | 'ajuste';

export interface Movimiento {
    id: string;
    fecha: string; // YYYY-MM-DD
    tipo: TipoMovimiento;
    minutos: number; // signed: negative leaves the bank
    nota: string;
}

export interface Banco {
    saldo: number; // minutes, all time
    movimientos: Movimiento[]; // selected month only
}
