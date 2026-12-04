// Builds the installer and publishes it as GitHub release v<version>, which the installed apps
// pick up through the in-app updater. Bump "version" in packages/desktop/package.json first.
// Usage: npm run release
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const run = (cmd) => execSync(cmd, { stdio: 'inherit' });
const out = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();
const fail = (msg) => {
  console.error(`release: ${msg}`);
  process.exit(1);
};

const { version } = JSON.parse(readFileSync('packages/desktop/package.json', 'utf8'));
const tag = `v${version}`;

if (out('git status --porcelain')) fail('commit your changes first.');
run('git fetch --quiet --tags origin');
if (out('git rev-parse HEAD') !== out('git rev-parse @{u}')) fail('push your commits first.');
try {
  out('gh auth status');
} catch {
  fail('log in to GitHub first: gh auth login');
}
try {
  out(`gh release view ${tag}`);
  fail(`${tag} already exists. Bump "version" in packages/desktop/package.json.`);
} catch (e) {
  if (e.status === undefined) throw e; // a real error, not "release not found"
}

// The version before this one must have been released too, or it was bumped and then skipped
// (1.2.0 was never published: v1.1.0 went straight to v1.3.0). Versions before 1.1.0 had no releases.
const versionAt = (sha) =>
  JSON.parse(out(`git show ${sha}:packages/desktop/package.json`)).version;
const previous = out('git log --format=%H -- packages/desktop/package.json')
  .split('\n')
  .map(versionAt)
  .find((v) => v !== version);
const [major, minor] = (previous ?? '0.0.0').split('.').map(Number);
if (previous && (major > 1 || (major === 1 && minor >= 1)) && !out(`git tag -l v${previous}`)) {
  fail(`v${previous} was never released. Release it first, or set "version" back to ${previous}.`);
}

run('npm run dist:desktop');
// The MCP server works and a running one doesn't lock the install folder (else updates fail).
run('npm run check:mcp');
const dir = 'packages/desktop/release';
const files = [`TaskBoard-Setup-${version}.exe`, `TaskBoard-Setup-${version}.exe.blockmap`, 'latest.yml'].map(
  (f) => `${dir}/${f}`,
);
for (const f of files) if (!existsSync(f)) fail(`missing ${f}`);

run(`gh release create ${tag} ${files.map((f) => `"${f}"`).join(' ')} --title "TaskBoard ${version}" --generate-notes`);
console.log(`Published ${tag}. Installed apps will offer the update within a few hours (or Settings → Check now).`);
