import { db } from '@/lib/db';
import type { UserSettings } from '@/lib/types';

export const DEFAULT_SETTINGS: UserSettings = {
    salarioMensual: 0,
    horasJornada: 9,
    trabajaSabados: false,
    moneda: 'ARS',
};

export async function getSettings(userId: string): Promise<UserSettings> {
    const { rows } = await db.query<UserSettings>(
        `select "salarioMensual", "horasJornada", "trabajaSabados", moneda
         from user_settings where "userId" = $1`,
        [userId]
    );
    return rows[0] ?? DEFAULT_SETTINGS;
}
