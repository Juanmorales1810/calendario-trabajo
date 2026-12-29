import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';

export async function getUser() {
    const session = await auth.api.getSession({ headers: await headers() });
    return session?.user;
}

export const unauthorized = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 });

export const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });

export const notFound = () => NextResponse.json({ error: 'No encontrado' }, { status: 404 });
