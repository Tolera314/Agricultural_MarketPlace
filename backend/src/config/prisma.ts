import prismaPackage from '@prisma/client';
import type { PrismaClient as PrismaClientType } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import './env.js';

type PrismaClientConstructor = new (options: {
  adapter: PrismaPg;
  transactionOptions: {
    maxWait: number;
    timeout: number;
  };
  log: ('query' | 'info' | 'warn' | 'error')[];
}) => PrismaClientType;

const packageExports = prismaPackage as typeof prismaPackage & {
  PrismaClient: PrismaClientConstructor;
};
const PrismaClient = packageExports.PrismaClient;

const connectionString = process.env.DATABASE_URL;
const statementTimeoutMs = Math.max(5000, Number(process.env.PG_STATEMENT_TIMEOUT_MS || 25000));
const poolMax = Math.max(2, Number(process.env.PRISMA_POOL_MAX || 8));

const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 30000,
  idleTimeoutMillis: 30000,
  query_timeout: statementTimeoutMs,
  statement_timeout: statementTimeoutMs,
  keepAlive: true,
  allowExitOnIdle: true,
  max: poolMax,
});
pool.on('error', (err) => {
  console.warn('[PostgreSQL Pool Error]:', err.message);
});
const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({
  adapter,
  transactionOptions: {
    maxWait: 15000,
    timeout: 30000,
  },
  log: process.env.PRISMA_LOG_QUERIES === 'true' ? ['query', 'info', 'warn', 'error'] : ['error'],
});

export default prisma;
