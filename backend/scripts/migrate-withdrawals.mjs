#!/usr/bin/env node
/**
 * One-time idempotent migration helper (`MOCK-009`):
 * Migrates any remaining legacy `farmer_profiles.verificationDocuments.withdrawals`
 * JSON array items into first-class `farmer_withdrawals` table rows.
 */
import 'dotenv/config';
import prisma from '../src/config/prisma.js';

async function main() {
  const profiles = await prisma.farmerProfile.findMany({
    select: { id: true, userId: true, verificationDocuments: true },
  });

  let migratedCount = 0;
  for (const profile of profiles) {
    const rawDocs = profile.verificationDocuments;
    const docs =
      rawDocs && typeof rawDocs === 'object' && !Array.isArray(rawDocs)
        ? /** @type {Record<string, any>} */ ({ ...rawDocs })
        : {};
    const legacy = Array.isArray(docs.withdrawals) ? docs.withdrawals : [];
    if (legacy.length === 0) continue;

    for (let i = 0; i < legacy.length; i++) {
      const entry = legacy[i] || {};
      const amount = Number(entry.amount);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const reference =
        typeof entry.reference === 'string' && entry.reference.trim()
          ? entry.reference.trim()
          : `LEGACY-${profile.id.slice(0, 6)}-${i}`;

      await prisma.farmerWithdrawal.upsert({
        where: { reference },
        update: {},
        create: {
          farmerId: profile.userId,
          reference,
          amount,
          destination: String(entry.destination || 'Telebirr'),
          status: 'COMPLETED',
          requestedAt: entry.date ? new Date(entry.date) : new Date(),
          processedAt: entry.date ? new Date(entry.date) : new Date(),
        },
      });
      migratedCount += 1;
    }

    const cleanedDocs = { ...docs };
    delete cleanedDocs.withdrawals;
    await prisma.farmerProfile.update({
      where: { id: profile.id },
      data: { verificationDocuments: cleanedDocs },
    });
  }

  console.log(`✅ Migrated ${migratedCount} legacy withdrawal entries cleanly.`);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error('❌ Legacy withdrawal migration failed:', err);
  await prisma.$disconnect();
  process.exit(1);
});
