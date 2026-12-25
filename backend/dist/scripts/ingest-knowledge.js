import '../config/env.js';
import prisma from '../config/prisma.js';
import { ingestApprovedKnowledgeBase } from '../services/knowledge/knowledge-ingestion.js';
async function main() {
    const forceReindex = process.argv.includes('--force');
    console.log(`\n📚 AgriMarket Knowledge Base Ingestion${forceReindex ? ' (--force)' : ''}...`);
    const summary = await ingestApprovedKnowledgeBase({ forceReindex });
    console.log(`   pgvector active : ${summary.pgvectorEnabled ? 'YES (vector(384) + HNSW)' : 'NO (FTS + Cosine fallback)'}`);
    console.log(`   total sources   : ${summary.totalSources}`);
    console.log(`   indexed/updated : ${summary.indexedCount}`);
    console.log(`   skipped cached  : ${summary.skippedCount}`);
    console.log(`   removed stale   : ${summary.removedStaleCount}\n`);
    for (const r of summary.results) {
        console.log(`   - [${r.status}] ${r.slug} (v${r.version}, chunks: ${r.chunkCount})`);
    }
}
main()
    .catch((err) => {
    console.error('❌ Knowledge ingestion failed:', err);
    process.exitCode = 1;
})
    .finally(async () => {
    await prisma.$disconnect();
});
//# sourceMappingURL=ingest-knowledge.js.map