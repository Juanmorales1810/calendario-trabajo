import { z } from 'zod';
import { calculateTimeDiff } from '@/lib/time-utils';

const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida');
const horaOpcional = z.union([z.literal(''), hora]);
const fecha = z.iso.date('Fecha inválida');

export const workEntrySchema = z
    .object({
        fecha,
        entrada: hora,
        salida: hora,
        ubicacion: z.string().max(100),
        entrada2: horaOpcional,
        salida2: horaOpcional,
        observaciones: z.string().max(1000),
    })
    // An exit earlier than the entry is a night shift, so only equal times are rejected.
    .refine((d) => d.salida !== d.entrada, {
        message: 'La salida no puede ser igual a la entrada',
        path: ['salida'],
    })
    .refine((d) => !d.entrada2 === !d.salida2, {
        message: 'Completá entrada y salida del segundo turno',
        path: ['salida2'],
    })
    .refine((d) => !d.entrada2 || d.salida2 !== d.entrada2, {
        message: 'La salida no puede ser igual a la entrada',
        path: ['salida2'],
    })
    .refine(
        (d) =>
            calculateTimeDiff(d.entrada, d.salida) + calculateTimeDiff(d.entrada2, d.salida2) <=
            24 * 60,
        { message: 'Los turnos suman más de 24 horas', path: ['salida2'] }
    );

export type WorkEntryFormData = z.infer<typeof workEntrySchema>;

export const clockSchema = z.object({
    action: z.enum(['clock-in', 'clock-out', 'clock-in-2', 'clock-out-2']),
    // The browser's local date and time: the server runs in UTC.
    clientDate: fecha.optional(),
    clientTime: hora.optional(),
    ubicacion: z.string().max(100).optional(),
});

export const movimientoSchema = z
    .object({
        fecha,
        tipo: z.enum(['compensacion', 'pago', 'ajuste']),
        minutos: z.number().int().min(-60000).max(60000),
        nota: z.string().max(500),
    })
    .refine((d) => (d.tipo === 'ajuste' ? d.minutos !== 0 : d.minutos < 0), {
        message: 'Cantidad de horas inválida',
        path: ['minutos'],
    });

export const settingsSchema = z.object({
    salarioMensual: z.number('Ingresá un número').min(0, 'El salario debe ser positivo'),
    horasJornada: z.number().min(1).max(24, 'Máximo 24 horas'),
    trabajaSabados: z.boolean(),
    moneda: z.string().min(1, 'La moneda es requerida').max(10),
});

export type SettingsFormData = z.infer<typeof settingsSchema>;

export const pushSubscriptionSchema = z.object({
    endpoint: z.url().max(2000),
    keys: z.object({ p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(500) }),
});

export const loginSchema = z.object({
    email: z.string().email('Email inválido'),
    password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
});

export type LoginFormData = z.infer<typeof loginSchema>;

export const registerSchema = z
    .object({
        name: z.string().min(2, 'El nombre debe tener al menos 2 caracteres'),
        email: z.string().email('Email inválido'),
        password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
        confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword, {
        message: 'Las contraseñas no coinciden',
        path: ['confirmPassword'],
    });

export type RegisterFormData = z.infer<typeof registerSchema>;
