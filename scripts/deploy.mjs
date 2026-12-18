import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 5000;
const PROJECT_ID = 'lowervibemusic';

function clearHostingCache() {
  const cacheDir = path.resolve(process.cwd(), '.firebase');
  if (!fs.existsSync(cacheDir)) return;
  for (const file of fs.readdirSync(cacheDir)) {
    if (file.startsWith('hosting.') && file.endsWith('.cache')) {
      try {
        fs.unlinkSync(path.join(cacheDir, file));
      } catch {}
    }
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  console.log('[deploy] Building LOWERVIBE...');
  const build = spawnSync('npm run build', { stdio: 'inherit', shell: true });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    if (attempt > 1) {
      console.log(`[deploy] Retry ${attempt}/${MAX_ATTEMPTS}: clearing stale hosting cache and resuming upload...`);
      clearHostingCache();
      await sleep(RETRY_DELAY_MS);
    }

    console.log(`[deploy] Deploying to ${PROJECT_ID} (attempt ${attempt}/${MAX_ATTEMPTS})...`);
    const res = spawnSync(
      `npx firebase-tools deploy --only hosting,firestore:rules,firestore:indexes --project ${PROJECT_ID}`,
      { stdio: 'inherit', shell: true }
    );

    if (res.status === 0) {
      console.log('[deploy] Deployment completed successfully.');
      process.exit(0);
    }

    console.warn(`[deploy] Attempt ${attempt} failed (exit code ${res.status ?? 'unknown'}).`);
  }

  console.error(
    '[deploy] All deploy attempts failed. Check your mobile/Wi-Fi connection and run `npm run deploy` again (already-uploaded files are skipped automatically).'
  );
  process.exit(1);
}

run();
