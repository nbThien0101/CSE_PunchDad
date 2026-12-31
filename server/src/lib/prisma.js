const { PrismaClient } = require('@prisma/client');

const GLOBAL_PRISMA_KEY = '__hitdadPrismaClient';

/**
 * Shared PrismaClient singleton for the entire Node.js process.
 * Prevents spawning multiple Prisma Query Engines and redundant PostgreSQL
 * connection pools (critical on memory-constrained hosts like Render Free 512MB).
 */
function getPrismaClient() {
  if (!globalThis[GLOBAL_PRISMA_KEY]) {
    globalThis[GLOBAL_PRISMA_KEY] = new PrismaClient({
      log: process.env.NODE_ENV === 'production' ? ['error', 'warn'] : ['error'],
    });
  }
  return globalThis[GLOBAL_PRISMA_KEY];
}

const prisma = getPrismaClient();

module.exports = prisma;
