'use client';

import { useState, useEffect, useCallback, useLayoutEffect, useRef, Fragment } from 'react';
import { Button } from '@/components/ui/button';
import { LogIn, LogOut, Play, Square, Clock } from 'lucide-react';
import { toast } from 'sonner';
import {
    guardarFichaje,
    leerFichaje,
    type ClockState,
    type ClockStatus,
} from '@/lib/fichaje-local';
import { formatDate } from '@/lib/time-utils';
import { cn } from '@/lib/utils';

const IDB_DB = 'horaswork-sync';
const IDB_STORE = 'pending-clock-actions';
const SYNC_TAG = 'sync-clock-actions';

function openSyncDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(IDB_DB, 1);
        req.onupgradeneeded = (e) => {
            (e.target as IDBOpenDBRequest).result.createObjectStore(IDB_STORE, { keyPath: 'id' });
        };
        req.onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result);
        req.onerror = (e) => reject((e.target as IDBOpenDBRequest).error);
    });
}

async function queueClockAction(
    action: string,
    clientTime: string,
    clientDate: string
): Promise<void> {
    const db = await openSyncDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const req = tx
            .objectStore(IDB_STORE)
            .put({ id: Date.now(), action, clientTime, clientDate });
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject((e.target as IDBRequest).error);
    });
}

/** What the card shows right after a tap, before the server confirms it. */
function aplicarAccion(state: ClockState, action: string, hora: string): ClockState {
    switch (action) {
        case 'clock-in':
            return { status: 'clocked-in', entrada: hora };
        case 'clock-out':
            return { ...state, status: 'between-shifts', salida: hora };
        case 'clock-in-2':
            return { ...state, status: 'clocked-in-2', entrada2: hora };
        default:
            return { ...state, status: 'done', salida2: hora };
    }
}

/** Taps this close to a state change were aimed at the previous button. */
const GRACIA_MS = 700;

interface ClockButtonProps {
    onClockAction?: () => void;
}

export function ClockButton({ onClockAction }: ClockButtonProps) {
    const [state, setState] = useState<ClockState>({ status: 'idle' });
    const [loading, setLoading] = useState(false);
    const [currentTime, setCurrentTime] = useState('');
    // Bumped on every tap: a status request that started before it is outdated.
    const version = useRef(0);
    const cambiadoEn = useRef(0);
    const statusVisto = useRef(state.status);

    useEffect(() => {
        if (statusVisto.current === state.status) return;
        statusVisto.current = state.status;
        cambiadoEn.current = Date.now();
    }, [state.status]);

    // Last known state of this device, painted before the server answers
    useLayoutEffect(() => {
        const guardado = leerFichaje();
        // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage does not exist while prerendering
        if (guardado) setState(guardado);
    }, []);

    // Live clock
    useEffect(() => {
        const tick = () => {
            const now = new Date();
            setCurrentTime(
                now.toLocaleTimeString('es-ES', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                })
            );
        };
        tick();
        const interval = setInterval(tick, 1000);
        return () => clearInterval(interval);
    }, []);

    const fetchStatus = useCallback(async () => {
        const pedida = version.current;
        try {
            const now = new Date();
            const res = await fetch(
                `/api/clock?fecha=${formatDate(now)}&hora=${now.toTimeString().slice(0, 5)}`
            );
            if (res.ok) {
                const data: ClockState = await res.json();
                if (pedida !== version.current) return;
                setState(data);
                guardarFichaje(data);
            }
        } catch {
            // Offline: keep the last known state
        }
    }, []);

    useEffect(() => {
        fetchStatus();
    }, [fetchStatus]);

    // Listen for background-sync completion messages from the service worker
    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        const handler = (event: MessageEvent) => {
            if (event.data?.type === 'SYNC_COMPLETE') {
                fetchStatus();
                onClockAction?.();
                toast.success('Fichaje sincronizado correctamente');
            }
        };
        navigator.serviceWorker.addEventListener('message', handler);
        return () => navigator.serviceWorker.removeEventListener('message', handler);
    }, [fetchStatus, onClockAction]);

    const handleAction = useCallback(
        async (action: string) => {
            if (Date.now() - cambiadoEn.current < GRACIA_MS) return;
            version.current++;
            setLoading(true);
            const previo = state;
            const now = new Date();
            const hh = now.getHours().toString().padStart(2, '0');
            const mm = now.getMinutes().toString().padStart(2, '0');
            const clientTime = `${hh}:${mm}`;
            const clientDate = formatDate(now);
            const optimista = aplicarAccion(previo, action, clientTime);
            setState(optimista);
            try {
                const res = await fetch('/api/clock', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action, clientTime, clientDate }),
                });
                if (res.ok) {
                    const data = await res.json();
                    setState(data);
                    cambiadoEn.current = Date.now(); // a double tap must not clock out
                    guardarFichaje(data);
                    onClockAction?.();
                } else {
                    const body = await res.json().catch(() => null);
                    toast.error(body?.error ?? 'No se pudo registrar el fichaje');
                    setState(previo);
                    fetchStatus();
                }
            } catch {
                // Network error — queue for background sync
                try {
                    if ('serviceWorker' in navigator && 'SyncManager' in window) {
                        await queueClockAction(action, clientTime, clientDate);
                        const reg = await navigator.serviceWorker.ready;
                        await (
                            reg as ServiceWorkerRegistration & {
                                sync: { register(tag: string): Promise<void> };
                            }
                        ).sync.register(SYNC_TAG);
                        guardarFichaje(optimista);
                        toast.info('Sin conexión. El fichaje se enviará en cuanto vuelva la red.');
                    } else {
                        setState(previo);
                        toast.error(
                            'Sin conexión y sincronización no disponible en este navegador.'
                        );
                    }
                } catch {
                    setState(previo);
                    toast.error('Error al registrar el fichaje.');
                }
            } finally {
                setLoading(false);
            }
        },
        [state, onClockAction, fetchStatus]
    );

    const statusConfig: Record<
        ClockStatus,
        {
            label: string;
            action: string;
            actionLabel: string;
            icon: typeof LogIn;
            variant: 'default' | 'destructive' | 'outline' | 'secondary';
            secondaryAction?: string;
            secondaryLabel?: string;
            secondaryIcon?: typeof Play;
        }
    > = {
        idle: {
            label: 'Sin fichar hoy',
            action: 'clock-in',
            actionLabel: 'Marcar entrada',
            icon: LogIn,
            variant: 'default',
        },
        'clocked-in': {
            label: `Entrada: ${state.entrada}`,
            action: 'clock-out',
            actionLabel: 'Marcar salida',
            icon: LogOut,
            variant: 'destructive',
        },
        'between-shifts': {
            label: 'Día completo',
            action: 'clock-in-2',
            actionLabel: 'Agregar turno 2',
            icon: Play,
            variant: 'secondary',
        },
        'clocked-in-2': {
            label: `T2 entrada: ${state.entrada2}`,
            action: 'clock-out-2',
            actionLabel: 'Salida turno 2',
            icon: Square,
            variant: 'destructive',
        },
        done: {
            label: 'Día completo',
            action: '',
            actionLabel: '',
            icon: Clock,
            variant: 'outline',
        },
    };

    const config = statusConfig[state.status];
    const Icon = config.icon;
    const isRunning = state.status === 'clocked-in' || state.status === 'clocked-in-2';
    const [hh = '--', mm = '--'] = currentTime.split(':');

    // Punch card: the day's four possible stamps, in order
    const steps = [
        { label: 'E1', value: state.entrada },
        { label: 'S1', value: state.salida },
        { label: 'E2', value: state.entrada2 },
        { label: 'S2', value: state.salida2 },
    ] as const;

    return (
        <div className="bg-card flex flex-col gap-4 rounded-xl border p-5 shadow-xs">
            <div className="flex flex-col items-center gap-4 sm:flex-row sm:justify-between">
                <div className="flex items-center gap-4">
                    {/* Live clock — LCD-style display */}
                    <div
                        className={cn(
                            'bg-foreground/[0.03] flex h-14 items-center justify-center rounded-md border px-3 dark:bg-black/40',
                            isRunning && 'border-primary/40 motion-safe:animate-pulse'
                        )}>
                        <span className="text-primary font-mono text-2xl font-semibold tracking-wider tabular-nums">
                            {hh}
                            <span className="motion-safe:animate-pulse">:</span>
                            {mm}
                        </span>
                    </div>

                    <div>
                        <p className="text-muted-foreground text-xs tracking-wide uppercase">
                            Fichaje del día
                        </p>
                        <p className="text-sm font-medium">{config.label}</p>
                        {state.status === 'done' && (
                            <p className="text-muted-foreground text-xs">
                                {state.entrada} - {state.salida}
                                {state.entrada2 && ` | ${state.entrada2} - ${state.salida2}`}
                            </p>
                        )}
                        {state.status === 'between-shifts' && (
                            <p className="text-muted-foreground text-xs">
                                {state.entrada} - {state.salida} · turno 2 opcional
                            </p>
                        )}
                        {state.status === 'clocked-in' && (
                            <p className="text-muted-foreground text-xs">
                                Trabajando desde las {state.entrada}...
                            </p>
                        )}
                        {state.status === 'clocked-in-2' && (
                            <p className="text-muted-foreground text-xs">
                                Turno 1: {state.entrada} - {state.salida}
                            </p>
                        )}
                    </div>
                </div>

                {state.status === 'idle' ||
                state.status === 'clocked-in' ||
                state.status === 'clocked-in-2' ? (
                    <Button
                        onClick={() => handleAction(config.action)}
                        disabled={loading}
                        variant={config.variant}
                        size="lg"
                        className="w-full min-w-[180px] sm:w-auto">
                        <Icon className="mr-2 h-4 w-4" />
                        {loading ? 'Guardando...' : config.actionLabel}
                    </Button>
                ) : (
                    <div className="flex flex-col items-center gap-1.5 sm:items-end">
                        <div className="border-primary/50 text-primary flex -rotate-6 items-center gap-1.5 rounded-md border-2 border-dashed px-3 py-1.5 text-xs font-bold tracking-widest uppercase">
                            <Clock className="h-3.5 w-3.5" />
                            Completo
                        </div>
                        {state.status === 'between-shifts' && (
                            <Button
                                onClick={() => handleAction(config.action)}
                                disabled={loading}
                                variant="ghost"
                                size="sm"
                                className="text-muted-foreground hover:text-foreground">
                                <Icon className="mr-1.5 h-3.5 w-3.5" />
                                {loading ? 'Guardando...' : config.actionLabel}
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* Punch card row — one stamp per clock event of the day */}
            <div className="flex items-center gap-1.5">
                {steps.map((step, i) => (
                    <Fragment key={step.label}>
                        {i > 0 && (
                            <div
                                className={cn(
                                    'h-px flex-1',
                                    steps[i - 1].value ? 'bg-primary/40' : 'bg-border'
                                )}
                            />
                        )}
                        <div
                            title={
                                step.value
                                    ? `${step.label}: ${step.value}`
                                    : `${step.label}: pendiente`
                            }
                            className={cn(
                                'flex h-6 min-w-11 items-center justify-center rounded-full border px-1.5 font-mono text-[10px] font-medium tabular-nums',
                                step.value
                                    ? 'border-primary/40 bg-primary/10 text-primary'
                                    : 'border-border text-muted-foreground border-dashed'
                            )}>
                            {step.value || '··:··'}
                        </div>
                    </Fragment>
                ))}
            </div>
        </div>
    );
}
