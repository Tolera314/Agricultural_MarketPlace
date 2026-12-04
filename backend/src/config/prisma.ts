import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import './env.js';

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 60000,
  idleTimeoutMillis: 30000,
  query_timeout: 45000,
  keepAlive: true,
  allowExitOnIdle: true,
  max: 4,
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
