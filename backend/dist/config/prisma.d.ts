import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import './env.js';
declare const prisma: PrismaClient<{
    adapter: PrismaPg;
    transactionOptions: {
        maxWait: number;
        timeout: number;
    };
    log: ("error" | "info" | "query" | "warn")[];
}, "error" | "info" | "query" | "warn", import("@prisma/client/runtime/client").DefaultArgs>;
export default prisma;
//# sourceMappingURL=prisma.d.ts.map