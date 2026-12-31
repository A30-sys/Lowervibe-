import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 5000;
const PROJECT_ID = 'lowervibemusic';
const RELEASE_BASE_URL = 'https://github.com/A30-sys/Lowervibe-/releases/download/latest';
const DOWNLOAD_TIMEOUT_MS = 45000;
const MIN_APK_BYTES = 1024 * 1024; // 1 MB sanity floor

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

function computeFileSha256(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function hasZipMagicBytes(buffer) {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

async function fetchWithTimeout(url, timeoutMs = DOWNLOAD_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'lowervibe-deploy-script',
        'Cache-Control': 'no-cache',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadAndVerifyApk(fileName, expectedSha256) {
  const downloadsDir = path.resolve(process.cwd(), 'public', 'downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  const targetPath = path.join(downloadsDir, fileName);
  const tmpPath = `${targetPath}.tmp`;

  if (expectedSha256 && fs.existsSync(targetPath)) {
    try {
      const localSha = computeFileSha256(targetPath);
      const localSize = fs.statSync(targetPath).size;
      if (localSha === expectedSha256 && localSize >= MIN_APK_BYTES) {
        console.log(
          `[deploy] ${fileName} is already up to date (${(localSize / 1024 / 1024).toFixed(2)} MB, sha256 matches).`
        );
        return true;
      }
    } catch {}
  }

  const url = `${RELEASE_BASE_URL}/${fileName}`;
  console.log(`[deploy] Downloading latest ${fileName} from GitHub Release...`);
  try {
    const res = await fetchWithTimeout(url, DOWNLOAD_TIMEOUT_MS);
    if (!res.ok) {
      console.warn(`[deploy] WARNING: Failed to download ${fileName} (HTTP ${res.status}). Keeping existing local file if present.`);
      return false;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < MIN_APK_BYTES || !hasZipMagicBytes(buf)) {
      console.warn(
        `[deploy] WARNING: Downloaded ${fileName} failed integrity check (size=${buf.length} bytes). Keeping existing local file.`
      );
      return false;
    }
    if (expectedSha256) {
      const downloadedSha = crypto.createHash('sha256').update(buf).digest('hex');
      if (downloadedSha !== expectedSha256) {
        console.warn(
          `[deploy] WARNING: SHA-256 mismatch for ${fileName} (expected ${expectedSha256.slice(0, 12)}..., got ${downloadedSha.slice(0, 12)}...). Keeping existing local file.`
        );
        return false;
      }
    }
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, targetPath);
    console.log(`[deploy] Synced ${fileName} (${(buf.length / 1024 / 1024).toFixed(2)} MB).`);
    return true;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    console.warn(
      `[deploy] WARNING: Could not download ${fileName} (${err?.message || err}). Continuing with existing local file if present.`
    );
    return false;
  }
}

async function syncLatestApksFromRelease() {
  if (process.env.LOWERVIBE_SKIP_APK_SYNC === '1') {
    console.log('[deploy] Skipping GitHub Release APK sync (LOWERVIBE_SKIP_APK_SYNC=1).');
    return;
  }

  let targetCode = 0;
  try {
    const stateSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'utils', 'apkUpdateState.ts'),
      'utf8'
    );
    const match = stateSrc.match(/CURRENT_WEB_RELEASE_VERSION_CODE\s*=\s*(\d+)/);
    if (match) targetCode = Number(match[1]);
  } catch {}

  let expectedMainSha = '';
  try {
    const manifestRes = await fetchWithTimeout(`${RELEASE_BASE_URL}/lowervibe-v2.manifest.json`, 15000);
    if (manifestRes.ok) {
      const manifest = await manifestRes.json();
      if (manifest && typeof manifest.sha256 === 'string') {
        expectedMainSha = manifest.sha256.trim().toLowerCase();
      }
      const remoteCode = Number(manifest?.versionCode || 0);
      console.log(
        `[deploy] Latest GitHub Release reports LOWERVIBE v${manifest?.versionName || '?'} (code ${remoteCode || '?'}, needsRebuild=${Boolean(manifest?.needsRebuild)}).`
      );
      if (targetCode > 0 && remoteCode > 0 && remoteCode < targetCode) {
        console.warn(
          `[deploy] WARNING: GitHub Release is still code ${remoteCode}, but repo expects code ${targetCode}. Wait for GitHub Actions "Build LOWERVIBE V.2 Android APK" to turn green, then re-run npm run deploy!`
        );
      }
    } else {
      console.warn(`[deploy] WARNING: Could not read remote manifest (HTTP ${manifestRes.status}); proceeding with direct APK download.`);
    }
  } catch (err) {
    console.warn(`[deploy] WARNING: Could not reach GitHub Release manifest (${err?.message || err}). Continuing with existing local APKs.`);
    return;
  }

  await downloadAndVerifyApk('lowervibe-v2.apk', expectedMainSha);
  await downloadAndVerifyApk('lowervibe-creator.apk', '');
}

async function run() {
  await syncLatestApksFromRelease();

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
