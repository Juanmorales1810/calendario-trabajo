import { formatDate } from '@/lib/time-utils';

export type ClockStatus = 'idle' | 'clocked-in' | 'between-shifts' | 'clocked-in-2' | 'done';

export interface ClockState {
    status: ClockStatus;
    entrada?: string;
    salida?: string;
    entrada2?: string;
    salida2?: string;
    entryId?: string;
}

const KEY = 'horaswork-fichaje';

/** Remembers the clock state so the button is right on open. The server still validates every tap. */
export function guardarFichaje(state: ClockState) {
    try {
        localStorage.setItem(KEY, JSON.stringify({ fecha: formatDate(new Date()), state }));
    } catch {
        // Storage blocked or full: the server answer is enough
    }
}

export function leerFichaje(): ClockState | null {
    try {
        const { fecha, state } = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {};
        if (!state) return null;
        // From another day only an open shift matters (night shift)
        const abierto = state.status === 'clocked-in' || state.status === 'clocked-in-2';
        return abierto || fecha === formatDate(new Date()) ? state : null;
    } catch {
        return null;
    }
}

export function borrarFichaje() {
    try {
        localStorage.removeItem(KEY);
    } catch {
        // Nothing to clear
    }
}
