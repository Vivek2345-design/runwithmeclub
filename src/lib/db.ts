import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Prisma's default pool grows with the number of processors the host reports, which on a shared host can exhaust the
// database's connections. A fixed size is set unless DATABASE_URL already says otherwise.
function pooledUrl() {
  const url = process.env.DATABASE_URL;
  if (!url?.startsWith("postgres") || /[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=${Number(process.env.DATABASE_POOL_SIZE) || 15}`;
}

export const db = globalForPrisma.prisma ?? new PrismaClient({ datasourceUrl: pooledUrl() });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
