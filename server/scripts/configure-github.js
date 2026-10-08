import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env');
try {
  const output = execFileSync('git', ['credential', 'fill'], { input: 'protocol=https\nhost=github.com\n\n', encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, stdio: ['pipe', 'pipe', 'pipe'] });
  const credentials = Object.fromEntries(output.trim().split(/\r?\n/).map(line => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1)]; }));
  if (!credentials.password || /[\r\n]/.test(credentials.password)) throw new Error('No usable saved GitHub credential');
  const response = await fetch('https://api.github.com/repos/Aadikhanux/KeySentry-Test-Data', { headers: { Authorization: `Bearer ${credentials.password}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Authenticated repository access failed (HTTP ${response.status})`);
  let environment = await readFile(envPath, 'utf8');
  const setting = `GITHUB_TOKEN=${credentials.password}`;
  environment = /^GITHUB_TOKEN=.*$/m.test(environment) ? environment.replace(/^GITHUB_TOKEN=.*$/m, () => setting) : environment + '\n' + setting + '\n';
  await writeFile(envPath, environment);
  console.log(`GitHub token saved to ignored server/.env. Test repository access verified. API requests remaining: ${response.headers.get('x-ratelimit-remaining')}. Restart backend to apply.`);
} catch (error) { console.error(error.message || 'GitHub configuration failed'); process.exitCode = 1; }
