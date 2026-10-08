import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { access } from 'node:fs/promises';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const directory = path.join(root, 'test-repositories/keysentry-test-data');
const name = 'KeySentry-Test-Data';
await access(path.join(directory, 'expected-results.json'));
let credential;
try {
  const result = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, stdio: ['pipe', 'pipe', 'pipe'] });
  credential = Object.fromEntries(result.trim().split(/\r?\n/).map(line => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)]; }));
} catch { console.error('GitHub credentials unavailable. Sign in through Git Credential Manager and rerun.'); process.exit(1); }
const headers = { Authorization: `Bearer ${credential.password}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
const identity = await fetch('https://api.github.com/user', { headers });
if (!identity.ok) throw new Error(`GitHub sign-in failed (HTTP ${identity.status})`);
const user = await identity.json();
const existing = await fetch(`https://api.github.com/repos/${user.login}/${name}`, { headers });
if (existing.ok) throw new Error('The test repository already exists; refusing to overwrite it.');
if (existing.status !== 404) throw new Error(`Repository check failed (HTTP ${existing.status})`);
const creation = await fetch('https://api.github.com/user/repos', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ name, description: 'Nonfunctional synthetic credentials and clean controls for KeySentry testing.', private: false, auto_init: false }) });
if (!creation.ok) throw new Error(`GitHub repository creation failed (HTTP ${creation.status}). Your saved GitHub credential may not allow repository creation.`);
const repository = await creation.json();
const git = args => execFileSync('git', args, { cwd: directory, stdio: 'inherit' });
git(['init', '-b', 'main']);
git(['add', '.']);
git(['commit', '-m', 'Add synthetic secret detection fixtures and clean controls']);
git(['remote', 'add', 'origin', repository.clone_url]);
git(['push', '-u', 'origin', 'main']);
console.log(`Published ${repository.html_url}`);
