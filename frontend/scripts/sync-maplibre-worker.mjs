import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

try {
  const pkgPath = require.resolve('maplibre-gl/package.json');
  const sourceWorker = path.join(path.dirname(pkgPath), 'dist', 'maplibre-gl-worker.mjs');
  const targetDir = path.join(frontendRoot, 'public', 'workers');
  const targetWorker = path.join(targetDir, 'maplibre-gl-worker.js');

  if (!fs.existsSync(sourceWorker)) {
    console.warn('[sync-maplibre-worker] Source worker not found:', sourceWorker);
    process.exit(0);
  }

  fs.mkdirSync(targetDir, { recursive: true });
  const sourceBuf = fs.readFileSync(sourceWorker);
  const existingBuf = fs.existsSync(targetWorker) ? fs.readFileSync(targetWorker) : null;

  if (!existingBuf || !sourceBuf.equals(existingBuf)) {
    fs.writeFileSync(targetWorker, sourceBuf);
    console.log('[sync-maplibre-worker] Synced public/workers/maplibre-gl-worker.js');
  }
} catch (err) {
  console.warn('[sync-maplibre-worker] Skipped worker sync:', err?.message || err);
}
