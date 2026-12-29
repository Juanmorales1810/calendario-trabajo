'use client';

import { useState } from 'react';
import { Minus, PiggyBank, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    formatDate,
    jornadaDelDia,
    minutesToDisplay,
    parseFecha,
    saldoDelDia,
    saldoToDisplay,
} from '@/lib/time-utils';
import type { Banco, TipoMovimiento, UserSettings, WorkEntry } from '@/lib/types';
import { cn } from '@/lib/utils';

const TIPOS: Record<TipoMovimiento, { label: string; ayuda: string }> = {
    compensacion: {
        label: 'Horas compensadas',
        ayuda: 'Un día que no trabajás y pagás con horas del banco. Si trabajaste parte del día, no lo cargues: la diferencia se descuenta sola.',
    },
    pago: {
        label: 'Horas cobradas',
        ayuda: 'Horas extras que te pagaron: salen del banco y suman a tu salario estimado.',
    },
    ajuste: {
        label: 'Ajuste de saldo',
        ayuda: 'Para cargar un saldo inicial o corregir. Suma o resta.',
    },
};

interface BancoHorasProps {
    banco: Banco;
    entries: WorkEntry[];
    settings: UserSettings;
    mesLabel: string;
    onChange: () => void;
}

export function BancoHoras({ banco, entries, settings, mesLabel, onChange }: BancoHorasProps) {
    const [open, setOpen] = useState(false);

    let generadas = 0;
    let faltantes = 0;
    for (const e of entries) {
        const saldo = saldoDelDia(e);
        if (saldo > 0) generadas += saldo;
        else faltantes += saldo;
    }
    const movimientos = banco.movimientos.reduce((sum, m) => sum + m.minutos, 0);

    const eliminar = async (id: string) => {
        if (!confirm('¿Eliminar este movimiento? El saldo se recalcula.')) return;
        try {
            const res = await fetch(`/api/banco/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error();
            onChange();
        } catch {
            toast.error('No se pudo eliminar el movimiento');
        }
    };

    return (
        <section aria-labelledby="banco-titulo" className="bg-card rounded-xl border shadow-xs">
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                    <PiggyBank aria-hidden className="text-muted-foreground h-6 w-6 shrink-0" />
                    <div>
                        <h2
                            id="banco-titulo"
                            className="text-muted-foreground text-xs tracking-wide uppercase">
                            Banco de horas
                        </h2>
                        <p
                            className={cn(
                                'font-mono text-3xl font-semibold tabular-nums',
                                banco.saldo < 0 && 'text-destructive'
                            )}>
                            {saldoToDisplay(banco.saldo)}
                        </p>
                        <p className="text-muted-foreground text-xs">
                            {banco.saldo > 0
                                ? 'horas a tu favor'
                                : banco.saldo < 0
                                  ? 'horas que debés'
                                  : 'saldo en cero'}
                        </p>
                    </div>
                </div>

                <Dialog open={open} onOpenChange={setOpen}>
                    <DialogTrigger asChild>
                        <Button variant="outline">
                            <Minus className="mr-2 h-4 w-4" />
                            Usar o ajustar horas
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle>Movimiento del banco</DialogTitle>
                            <DialogDescription>
                                Saldo actual: {saldoToDisplay(banco.saldo)}
                            </DialogDescription>
                        </DialogHeader>
                        <MovimientoForm
                            settings={settings}
                            onSuccess={() => {
                                setOpen(false);
                                onChange();
                            }}
                        />
                    </DialogContent>
                </Dialog>
            </div>

            <dl className="divide-border grid grid-cols-3 divide-x border-t text-center">
                {[
                    { label: 'Generadas', value: generadas },
                    { label: 'Faltantes', value: faltantes },
                    { label: 'Movimientos', value: movimientos },
                ].map((item) => (
                    <div key={item.label} className="px-2 py-3">
                        <dt className="text-muted-foreground text-xs">{item.label}</dt>
                        <dd className="font-mono font-medium tabular-nums">
                            {saldoToDisplay(item.value)}
                        </dd>
                    </div>
                ))}
            </dl>

            {banco.movimientos.length > 0 && (
                <ul
                    aria-label={`Movimientos de ${mesLabel}`}
                    className="divide-border divide-y border-t text-sm">
                    {banco.movimientos.map((m) => (
                        <li key={m.id} className="flex items-center gap-3 px-5 py-2">
                            <span className="text-muted-foreground tabular-nums">
                                {parseFecha(m.fecha).toLocaleDateString('es-AR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                })}
                            </span>
                            <span className="min-w-0 flex-1">
                                {TIPOS[m.tipo].label}
                                {m.nota && (
                                    <span className="text-muted-foreground block truncate text-xs">
                                        {m.nota}
                                    </span>
                                )}
                            </span>
                            <span className="font-mono font-medium tabular-nums">
                                {saldoToDisplay(m.minutos)}
                            </span>
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Eliminar movimiento de ${minutesToDisplay(Math.abs(m.minutos))}`}
                                className="text-destructive hover:text-destructive"
                                onClick={() => eliminar(m.id)}>
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function MovimientoForm({
    settings,
    onSuccess,
}: {
    settings: UserSettings;
    onSuccess: () => void;
}) {
    const [tipo, setTipo] = useState<TipoMovimiento>('compensacion');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    // Default to a full workday; Saturdays and Sundays may expect none.
    const jornada = jornadaDelDia(formatDate(new Date()), settings) || settings.horasJornada * 60;

    const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const minutos = Number(form.get('horas')) * 60 + Number(form.get('minutos'));
        const suma = tipo === 'ajuste' && form.get('signo') === 'suma';
        setError('');
        if (!minutos) {
            setError('Ingresá una cantidad de horas');
            return;
        }
        setSaving(true);
        try {
            const res = await fetch('/api/banco', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fecha: form.get('fecha'),
                    tipo,
                    minutos: suma ? minutos : -minutos,
                    nota: form.get('nota'),
                }),
            });
            if (res.ok) {
                toast.success('Movimiento registrado');
                onSuccess();
            } else {
                const body = await res.json().catch(() => null);
                setError(body?.error ?? 'No se pudo guardar el movimiento');
            }
        } catch {
            setError('Sin conexión. Probá de nuevo.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor="mov-tipo">Tipo</Label>
                <Select value={tipo} onValueChange={(v) => setTipo(v as TipoMovimiento)}>
                    <SelectTrigger id="mov-tipo" className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {Object.entries(TIPOS).map(([value, t]) => (
                            <SelectItem key={value} value={value}>
                                {t.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
                <p className="text-muted-foreground text-xs">{TIPOS[tipo].ayuda}</p>
            </div>

            {tipo === 'ajuste' && (
                <fieldset className="flex gap-4 text-sm">
                    <legend className="sr-only">Sentido del ajuste</legend>
                    <label className="flex items-center gap-2">
                        <input type="radio" name="signo" value="suma" defaultChecked /> Sumar
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="radio" name="signo" value="resta" /> Restar
                    </label>
                </fieldset>
            )}

            <div className="space-y-2">
                <Label htmlFor="mov-fecha">Fecha</Label>
                <Input
                    id="mov-fecha"
                    name="fecha"
                    type="date"
                    required
                    defaultValue={formatDate(new Date())}
                />
            </div>

            <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                    <Label htmlFor="mov-horas">Horas</Label>
                    <Input
                        id="mov-horas"
                        name="horas"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={999}
                        required
                        defaultValue={Math.floor(jornada / 60)}
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="mov-minutos">Minutos</Label>
                    <Input
                        id="mov-minutos"
                        name="minutos"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={59}
                        required
                        defaultValue={jornada % 60}
                    />
                </div>
            </div>

            <div className="space-y-2">
                <Label htmlFor="mov-nota">Nota (opcional)</Label>
                <Input id="mov-nota" name="nota" maxLength={500} />
            </div>

            {error && (
                <p role="alert" className="text-destructive text-sm">
                    {error}
                </p>
            )}

            <Button type="submit" className="w-full" disabled={saving}>
                {saving ? 'Guardando...' : 'Guardar movimiento'}
            </Button>
        </form>
    );
}
