import { Pool, types } from 'pg';

// `date` columns stay as 'YYYY-MM-DD' strings: a JS Date would shift the day by timezone.
types.setTypeParser(types.builtins.DATE, (v) => v);

const globalForDb = globalThis as unknown as { pool?: Pool };

// Reused across hot reloads and warm serverless invocations.
export const db = (globalForDb.pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
}));

/** Postgres unique_violation: the row already exists. */
export function isUniqueViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23505';
}
