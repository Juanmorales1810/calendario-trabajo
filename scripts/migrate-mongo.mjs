// Copies users, accounts, entries, settings and push subscriptions from MongoDB to Supabase.
// MongoDB is only read. Everything is written in one transaction: all or nothing.
//
//   node --env-file=.env.local scripts/migrate-mongo.mjs            (dry run: reads and reports)
//   node --env-file=.env.local scripts/migrate-mongo.mjs --apply    (writes to DATABASE_URL)
import { MongoClient } from 'mongodb';
import pg from 'pg';
import {
    calcularHoras,
    getDayName,
    jornadaDelDia,
    saldoDelDia,
    saldoToDisplay,
} from '../src/lib/time-utils.ts';

const apply = process.argv.includes('--apply');
const TZ = 'America/Argentina/Buenos_Aires';
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const toFecha = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: TZ });

const problemas = [];
const avisos = [];

// Empty stays empty; anything else unreadable is reported instead of silently dropped.
const hora = (valor, id) => {
    if (!valor) return '';
    const padded = /^\d:\d\d$/.test(valor) ? `0${valor}` : valor;
    if (!HORA.test(padded)) problemas.push(`registro ${id}: hora ilegible "${valor}"`);
    return padded;
};

const mongo = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
const read = (name) => mongo.db().collection(name).find().toArray();
let users, accounts, entries, settings, subs;
try {
    await mongo.connect();
    [users, accounts, entries, settings, subs] = await Promise.all(
        ['user', 'account', 'workentries', 'usersettings', 'pushsubscriptions'].map(read)
    );
} finally {
    await mongo.close();
}

const userIds = new Set(users.map((u) => String(u._id)));
const deUsuario = (nombre, docs) => {
    const ok = docs.filter((d) => userIds.has(String(d.userId)));
    if (ok.length < docs.length)
        avisos.push(`${nombre}: ${docs.length - ok.length} sin usuario existente, se omiten`);
    return ok;
};
accounts = deUsuario('cuentas', accounts);
entries = deUsuario('registros', entries);
settings = deUsuario('configuraciones', settings);
subs = deUsuario('suscripciones', subs);

// One entry per day: the latest one saved is the correction of the previous ones.
const porDia = new Map();
for (const e of entries.sort((a, b) => a.createdAt - b.createdAt)) {
    const clave = `${e.userId} ${toFecha(e.fecha)}`;
    const previo = porDia.get(clave);
    if (previo)
        avisos.push(
            `${toFecha(e.fecha)}: queda ${e.entrada}-${e.salida}, se descarta ` +
                `${previo.entrada}-${previo.salida || 'sin salida'} (${previo._id})`
        );
    porDia.set(clave, e);
}
entries = [...porDia.values()];

const cfgPorUsuario = new Map(settings.map((s) => [String(s.userId), s]));
let jornadasCorregidas = 0;
const filas = entries.map((e) => {
    const userId = String(e.userId);
    const fecha = toFecha(e.fecha);
    const t = {
        entrada: hora(e.entrada, e._id),
        salida: hora(e.salida, e._id),
        entrada2: hora(e.entrada2, e._id),
        salida2: hora(e.salida2, e._id),
    };
    if (!t.entrada) problemas.push(`registro ${e._id}: sin entrada (${fecha})`);

    // Overtime already recorded reveals the workday used back then. Otherwise trust the stored
    // one on weekdays; on weekends the old clock stored a full workday by mistake.
    const trabajado = (e.horasTurno ?? 0) + (e.horasTurno2 ?? 0);
    const cfg = cfgPorUsuario.get(userId);
    const segunConfig = jornadaDelDia(fecha, {
        horasJornada: cfg?.horasJornada ?? 9,
        trabajaSabados: cfg?.trabajaSabados ?? false,
    });
    const finde = ['sábado', 'domingo'].includes(getDayName(fecha));
    let jornada = finde ? segunConfig : (e.horasLaborales ?? segunConfig);
    if (e.horasExtras > 0) jornada = trabajado - e.horasExtras;
    jornada = Math.max(0, Math.round(jornada));
    if (jornada !== e.horasLaborales) jornadasCorregidas++;
    return { e, userId, fecha, ...t, ...calcularHoras(t, jornada) };
});

console.log(
    `MongoDB: ${users.length} usuarios, ${accounts.length} cuentas, ${filas.length} registros, ` +
        `${settings.length} configuraciones, ${subs.length} suscripciones push`
);
console.log(`Jornadas corregidas: ${jornadasCorregidas}`);
const saldos = new Map();
for (const f of filas) {
    const s = saldos.get(f.userId) ?? { dias: 0, minutos: 0 };
    saldos.set(f.userId, { dias: s.dias + 1, minutos: s.minutos + saldoDelDia(f) });
}
for (const [id, s] of saldos)
    console.log(`Saldo usuario …${id.slice(-6)}: ${saldoToDisplay(s.minutos)} en ${s.dias} días`);
for (const a of avisos) console.log(`Aviso: ${a}`);
if (problemas.length) {
    console.error(`\n${problemas.length} problemas, resolvelos en MongoDB antes de migrar:`);
    for (const p of problemas) console.error(`  - ${p}`);
    process.exit(1);
}
if (!apply) {
    console.log('\nPrueba sin escribir. Agregá --apply para migrar.');
    process.exit(0);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const insert = (tabla, fila) => {
    const cols = Object.keys(fila);
    return client.query(
        `insert into "${tabla}" (${cols.map((c) => `"${c}"`)}) values (${cols.map((_, i) => `$${i + 1}`)})`,
        Object.values(fila)
    );
};
const fechas = (d) => ({
    createdAt: d.createdAt ?? new Date(),
    updatedAt: d.updatedAt ?? d.createdAt ?? new Date(),
});
try {
    await client.query('begin');
    for (const u of users)
        await insert('user', {
            id: String(u._id),
            name: u.name,
            email: u.email,
            emailVerified: u.emailVerified ?? false,
            image: u.image ?? null,
            ...fechas(u),
        });
    for (const a of accounts)
        await insert('account', {
            id: String(a._id),
            accountId: String(a.accountId),
            providerId: a.providerId,
            userId: String(a.userId),
            password: a.password ?? null,
            ...fechas(a),
        });
    for (const s of settings)
        await insert('user_settings', {
            userId: String(s.userId),
            salarioMensual: s.salarioMensual ?? 0,
            horasJornada: s.horasJornada ?? 9,
            trabajaSabados: s.trabajaSabados ?? false,
            moneda: s.moneda ?? 'ARS',
            ...fechas(s),
        });
    for (const { e, ...fila } of filas)
        await insert('work_entry', {
            ...fila,
            ubicacion: e.ubicacion ?? '',
            observaciones: e.observaciones ?? '',
            ...fechas(e),
        });
    for (const p of subs)
        await insert('push_subscription', {
            userId: String(p.userId),
            endpoint: p.endpoint,
            p256dh: p.keys.p256dh,
            auth: p.keys.auth,
            ...fechas(p),
        });
    await client.query('commit');
    console.log('\nMigración completa.');
} catch (err) {
    await client.query('rollback');
    console.error('\nFalló: no se escribió nada.');
    throw err;
} finally {
    await client.end();
}
