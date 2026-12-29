'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { workEntrySchema, type WorkEntryFormData } from '@/lib/schemas';
import {
    calcularHoras,
    formatDate,
    jornadaDelDia,
    minutesToDisplay,
    parseFecha,
    saldoToDisplay,
} from '@/lib/time-utils';
import type { WorkEntry } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { TimePicker } from '@/components/ui/time-picker';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { CalendarIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface WorkEntryFormProps {
    entry?: WorkEntry | null;
    horasJornada: number;
    trabajaSabados: boolean;
    onSuccess: () => void;
}

export function WorkEntryForm({
    entry,
    horasJornada,
    trabajaSabados,
    onSuccess,
}: WorkEntryFormProps) {
    const [submitting, setSubmitting] = useState(false);
    const [dateOpen, setDateOpen] = useState(false);
    const [serverError, setServerError] = useState('');

    const initialDate = entry ? parseFecha(entry.fecha) : new Date();

    const [selectedDate, setSelectedDate] = useState<Date>(initialDate);

    const {
        register,
        handleSubmit,
        setValue,
        watch,
        formState: { errors },
    } = useForm<WorkEntryFormData>({
        resolver: zodResolver(workEntrySchema),
        defaultValues: entry
            ? {
                  fecha: entry.fecha,
                  entrada: entry.entrada,
                  salida: entry.salida,
                  ubicacion: entry.ubicacion,
                  entrada2: entry.entrada2 || '',
                  salida2: entry.salida2 || '',
                  observaciones: entry.observaciones || '',
              }
            : {
                  fecha: formatDate(new Date()),
                  entrada: '',
                  salida: '',
                  ubicacion: 'Oficina',
                  entrada2: '',
                  salida2: '',
                  observaciones: '',
              },
    });

    const fechaValue = watch('fecha');
    const entradaValue = watch('entrada');
    const salidaValue = watch('salida');
    const entrada2Value = watch('entrada2');
    const salida2Value = watch('salida2');

    const handleDateSelect = (date: Date | undefined) => {
        if (date) {
            setSelectedDate(date);
            setValue('fecha', formatDate(date));
            setDateOpen(false);
        }
    };

    const onSubmit = async (data: WorkEntryFormData) => {
        setSubmitting(true);
        setServerError('');
        try {
            const url = entry ? `/api/work-entries/${entry.id}` : '/api/work-entries';
            const method = entry ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });

            if (res.ok) {
                onSuccess();
            } else {
                const body = await res.json().catch(() => null);
                setServerError(body?.error ?? 'No se pudo guardar el registro');
            }
        } catch {
            setServerError('Sin conexión. Probá de nuevo.');
        } finally {
            setSubmitting(false);
        }
    };

    // Editing on the same date keeps the workday it was recorded with (same rule as the API)
    const jornada =
        entry && entry.fecha === fechaValue
            ? entry.horasLaborales
            : jornadaDelDia(fechaValue, { horasJornada, trabajaSabados });
    const preview = calcularHoras(
        {
            entrada: entradaValue,
            salida: salidaValue,
            entrada2: entrada2Value,
            salida2: salida2Value,
        },
        jornada
    );
    const previewTotal = preview.horasTurno + preview.horasTurno2;
    const previewSaldo = previewTotal - jornada;

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid">
                <div className="space-y-2">
                    <Label>Fecha</Label>
                    <Popover open={dateOpen} onOpenChange={setDateOpen}>
                        <PopoverTrigger asChild>
                            <Button
                                variant="outline"
                                className={cn(
                                    'w-full justify-start text-left font-normal',
                                    !selectedDate && 'text-muted-foreground'
                                )}>
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                {selectedDate
                                    ? format(selectedDate, 'PPP', { locale: es })
                                    : 'Seleccionar fecha'}
                            </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-2" align="start">
                            <Calendar
                                mode="single"
                                selected={selectedDate}
                                onSelect={handleDateSelect}
                                defaultMonth={selectedDate}
                                locale={es}
                            />
                        </PopoverContent>
                    </Popover>
                    <input type="hidden" {...register('fecha')} />
                    {errors.fecha && (
                        <p className="text-destructive text-xs">{errors.fecha.message}</p>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                    <Label htmlFor="entrada">Entrada</Label>
                    <TimePicker
                        value={entradaValue}
                        onChange={(v) => setValue('entrada', v)}
                        placeholder="Hora de entrada"
                    />
                    <input type="hidden" {...register('entrada')} />
                    {errors.entrada && (
                        <p className="text-destructive text-xs">{errors.entrada.message}</p>
                    )}
                </div>
                <div className="space-y-2">
                    <Label htmlFor="salida">Salida</Label>
                    <TimePicker
                        value={salidaValue}
                        onChange={(v) => setValue('salida', v)}
                        placeholder="Hora de salida"
                    />
                    <input type="hidden" {...register('salida')} />
                    {errors.salida && (
                        <p className="text-destructive text-xs">{errors.salida.message}</p>
                    )}
                </div>
            </div>

            <div className="space-y-2">
                <Label htmlFor="ubicacion">Ubicación</Label>
                <Select
                    defaultValue={entry?.ubicacion || 'Oficina'}
                    onValueChange={(v) => setValue('ubicacion', v)}>
                    <SelectTrigger>
                        <SelectValue placeholder="Seleccionar" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="Oficina">Oficina</SelectItem>
                        <SelectItem value="Remoto">Remoto</SelectItem>
                        <SelectItem value="Campo">Campo</SelectItem>
                        <SelectItem value="Otro">Otro</SelectItem>
                    </SelectContent>
                </Select>
            </div>

            {/* Second shift */}
            <div className="border-border space-y-3 rounded-md border p-3">
                <p className="text-muted-foreground text-sm font-medium">
                    Segundo turno (opcional)
                </p>
                <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="entrada2">Entrada 2</Label>
                        <TimePicker
                            value={entrada2Value}
                            onChange={(v) => setValue('entrada2', v)}
                            placeholder="Hora de entrada"
                        />
                        <input type="hidden" {...register('entrada2')} />
                        {errors.entrada2 && (
                            <p className="text-destructive text-xs">{errors.entrada2.message}</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="salida2">Salida 2</Label>
                        <TimePicker
                            value={salida2Value}
                            onChange={(v) => setValue('salida2', v)}
                            placeholder="Hora de salida"
                        />
                        <input type="hidden" {...register('salida2')} />
                        {errors.salida2 && (
                            <p className="text-destructive text-xs">{errors.salida2.message}</p>
                        )}
                    </div>
                </div>
            </div>

            <div className="space-y-2">
                <Label htmlFor="observaciones">Observaciones</Label>
                <Textarea id="observaciones" {...register('observaciones')} rows={2} />
            </div>

            {/* Preview */}
            {previewTotal > 0 && (
                <div className="bg-muted flex items-center justify-between rounded-md p-3 text-sm">
                    <div>
                        <p>
                            <span className="font-medium">Total: </span>
                            {minutesToDisplay(previewTotal)}
                        </p>
                        <p className="text-muted-foreground text-xs">
                            Jornada: {minutesToDisplay(jornada)}
                        </p>
                    </div>
                    <p className="font-medium">Banco: {saldoToDisplay(previewSaldo)}</p>
                </div>
            )}

            {serverError && (
                <p role="alert" className="text-destructive text-sm">
                    {serverError}
                </p>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Guardando...' : entry ? 'Actualizar registro' : 'Guardar registro'}
            </Button>
        </form>
    );
}
