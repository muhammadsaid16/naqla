import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const downloads = new URL('public/downloads/', root);
const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const manifest = JSON.parse(await readFile(new URL('release.json', downloads), 'utf8'));
const gradle = await readFile(new URL('android/app/build.gradle', root), 'utf8');
if (manifest.version !== version || !gradle.includes(`versionName '${version}'`)) {
  throw new Error('Package, Android and download versions must match.');
}

const expected = {
  apk: `naqlah-${version}.apk`,
  studio: `naqlah-android-studio-${version}.zip`,
  stockfish: 'stockfish-19-lite-nnue.zip',
};
const checksums = [];
for (const [kind, filename] of Object.entries(expected)) {
  const info = manifest[kind];
  if (info?.url !== `/downloads/${filename}`) throw new Error(`Unexpected ${kind} download URL.`);
  const bytes = await readFile(new URL(filename, downloads));
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== info.size || digest !== info.sha256 || bytes.subarray(0, 2).toString() !== 'PK') {
    throw new Error(`Release verification failed: ${filename}`);
  }
  checksums.push(`${digest}  ${filename}`);
  console.log(`Verified ${filename} (${bytes.length} bytes)`);
}
const metadata = await readFile(new URL('release.json', downloads));
checksums.push(`${createHash('sha256').update(metadata).digest('hex')}  release.json`);
await writeFile(new URL('SHA256SUMS.txt', downloads), checksums.join('\n') + '\n');
console.log('SHA256SUMS.txt ready. Verify the APK signature separately before publishing.');
