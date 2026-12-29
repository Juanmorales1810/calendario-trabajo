'use client';

import { memo } from 'react';
import { getDayName, minutesToDisplay, parseFecha, saldoDelDia, saldoToDisplay } from '@/lib/time-utils';
import type { WorkEntry } from '@/lib/types';
import { Button } from '@/components/ui/button';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Edit2, Trash2 } from 'lucide-react';

interface WorkEntryTableProps {
    entries: WorkEntry[];
    loading: boolean;
    onEdit: (entry: WorkEntry) => void;
    onDelete: (id: string) => void;
}

export const WorkEntryTable = memo(function WorkEntryTable({
    entries,
    loading,
    onEdit,
    onDelete,
}: WorkEntryTableProps) {
    if (loading) {
        return (
            <div className="bg-card rounded-lg border p-8 text-center">
                <p className="text-muted-foreground">Cargando registros...</p>
            </div>
        );
    }

    if (entries.length === 0) {
        return (
            <div className="bg-card rounded-lg border p-8 text-center">
                <p className="text-muted-foreground">
                    No hay registros para este período. Añade uno con el botón &quot;Nuevo
                    registro&quot;.
                </p>
            </div>
        );
    }

    return (
        <div className="bg-card overflow-hidden rounded-lg border">
            <Table>
                <TableHeader>
                    <TableRow className="bg-muted/50">
                        <TableHead className="px-4 py-3">Fecha</TableHead>
                        <TableHead className="px-4 py-3">Día</TableHead>
                        <TableHead className="px-4 py-3">Entrada</TableHead>
                        <TableHead className="px-4 py-3">Salida</TableHead>
                        <TableHead className="px-4 py-3">Turno</TableHead>
                        {/* <TableHead className="px-4 py-3">Laboral</TableHead> */}
                        <TableHead className="px-4 py-3">Banco</TableHead>
                        {/* <TableHead className="px-4 py-3">Ubicación</TableHead> */}
                        <TableHead className="px-4 py-3">Turno 2</TableHead>
                        {/* <TableHead className="px-4 py-3">Obs.</TableHead> */}
                        <TableHead className="px-4 py-3 text-right">Acciones</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {entries.map((entry) => {
                        const fecha = parseFecha(entry.fecha);
                        const saldo = saldoDelDia(entry);
                        const isWeekend = fecha.getDay() === 0 || fecha.getDay() === 6;

                        return (
                            <TableRow
                                key={entry.id}
                                className={`${isWeekend ? 'bg-muted/30' : ''} ${
                                    saldo > 0 ? 'border-l-2 border-l-amber-500' : ''
                                }`}>
                                <TableCell className="px-4 py-2.5">
                                    {fecha.toLocaleDateString('es-ES', {
                                        day: '2-digit',
                                        month: '2-digit',
                                    })}
                                </TableCell>
                                <TableCell className="px-4 py-2.5 capitalize">
                                    {getDayName(entry.fecha)}
                                </TableCell>
                                <TableCell className="px-4 py-2.5">
                                    {entry.entrada || '-'}
                                </TableCell>
                                <TableCell className="px-4 py-2.5">{entry.salida || '-'}</TableCell>
                                <TableCell className="px-4 py-2.5">
                                    {minutesToDisplay(entry.horasTurno)}
                                </TableCell>
                                {/* <TableCell className="px-4 py-2.5">
                                    {minutesToDisplay(entry.horasLaborales)}
                                </TableCell> */}
                                <TableCell className="px-4 py-2.5">
                                    <span
                                        className={
                                            saldo > 0
                                                ? 'font-medium text-amber-700 dark:text-amber-400'
                                                : saldo < 0
                                                  ? 'text-destructive font-medium'
                                                  : 'text-muted-foreground'
                                        }>
                                        {saldoToDisplay(saldo)}
                                    </span>
                                </TableCell>
                                {/* <TableCell className="px-4 py-2.5">
                                    {entry.ubicacion || '-'}
                                </TableCell> */}
                                <TableCell className="px-4 py-2.5">
                                    {entry.horasTurno2 > 0
                                        ? minutesToDisplay(entry.horasTurno2)
                                        : '-'}
                                </TableCell>
                                {/* <TableCell className="text-muted-foreground max-w-[120px] truncate px-4 py-2.5">
                                    {entry.observaciones || '-'}
                                </TableCell> */}
                                <TableCell className="px-4 py-2.5 text-right">
                                    <div className="flex justify-end gap-1">
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label={`Editar registro del ${entry.fecha}`}
                                            className="h-9 w-9"
                                            onClick={() => onEdit(entry)}>
                                            <Edit2 className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            aria-label={`Eliminar registro del ${entry.fecha}`}
                                            className="text-destructive hover:text-destructive h-9 w-9"
                                            onClick={() => onDelete(entry.id)}>
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </div>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
});
