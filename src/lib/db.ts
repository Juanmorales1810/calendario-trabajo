import { Pool, types } from 'pg';

// `date` columns stay as 'YYYY-MM-DD' strings: a JS Date would shift the day by timezone.
types.setTypeParser(types.builtins.DATE, (v) => v);

const globalForDb = globalThis as unknown as { pool?: Pool };

// Reused across hot reloads and warm serverless invocations.
export const db = (globalForDb.pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    // Opening a connection takes about a second, a query about 60ms: keep them a little longer.
    idleTimeoutMillis: 30_000,
}));

// Without a listener, an idle connection dropped by the server would crash the process.
if (!db.listenerCount('error')) {
    db.on('error', (err) => console.error('Conexión inactiva perdida:', err.message));
}

/** Postgres unique_violation: the row already exists. */
export function isUniqueViolation(err: unknown): boolean {
    return (err as { code?: string })?.code === '23505';
}
