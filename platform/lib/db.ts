import { PrismaClient } from '@prisma/client';
const runtime = globalThis as typeof globalThis & { libsearchDb?: PrismaClient };
export const db = runtime.libsearchDb ?? new PrismaClient();
if (process.env.NODE_ENV !== 'production') runtime.libsearchDb = db;
