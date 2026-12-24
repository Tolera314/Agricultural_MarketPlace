import prismaPackage from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import './env.js';
declare const prisma: prismaPackage.PrismaClient<{
    adapter: PrismaPg;
    transactionOptions: {
        maxWait: number;
        timeout: number;
    };
    log: ("query" | "info" | "warn" | "error")[];
}, "query" | "info" | "warn" | "error", import("@prisma/client/runtime/client").DefaultArgs>;
export default prisma;
//# sourceMappingURL=prisma.d.ts.map