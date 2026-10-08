import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanContent } from '../services/detector.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const directory = path.join(root, 'test-repositories/keysentry-test-data');
const cases = [
  ['aws.js', 'AWS Access Key', 'const accessKey = "AKIA0123456789BCDEFG";'],
  ['github.js', 'GitHub PAT', 'const credential = "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";'],
  ['github-fine-grained.js', 'GitHub Fine-grained PAT', 'const credential = "github_pat_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijklmnopqrstuvwxyz";'],
  ['openai.js', 'OpenAI', 'const credential = "sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdefghijkl";'],
  ['google.js', 'Google/Gemini', 'const credential = "AIzaSyABCDEFGHIJKLMNOPQRSTUVWXYZ0123456";'],
  ['generic.js', 'Generic Token', 'const api_key = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789abcdef";']
];
const expected = [];
for (const [file, type, content] of cases) {
  const filePath = `fixtures/${file}`;
  const source = '// SYNTHETIC, NONFUNCTIONAL credential for KeySentry detection testing.\n' + content + '\n';
  const findings = scanContent(source, filePath);
  if (findings.length !== 1 || findings[0].keyType !== type) throw new Error(`Fixture verification failed: ${file}`);
  await mkdir(path.join(directory, 'fixtures'), { recursive: true });
  await writeFile(path.join(directory, filePath), source);
  expected.push({ file: filePath, keyType: type, expectedFindings: 1, line: 2 });
}
await mkdir(path.join(directory, 'controls'), { recursive: true });
await writeFile(path.join(directory, 'controls/clean.js'), '// No exposed credentials.\nconst api_key = process.env.API_KEY;\n');
await writeFile(path.join(directory, 'controls/low-entropy.js'), 'const token = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";\n');
await writeFile(path.join(directory, 'controls/passwords.js'), '// Fake passwords: current KeySentry patterns do not detect password assignments.\n// This is a documented coverage check, not an expected alert.\nconst password = "R7v!k2Q@z9T#p4N$x6L%";\nconst database_password = "NeverUseThisForAuthentication!";\n');
expected.push({ file: 'controls/clean.js', expectedFindings: 0 }, { file: 'controls/low-entropy.js', expectedFindings: 0 }, { file: 'controls/passwords.js', expectedFindings: 0, note: 'Password formats are not covered by the current detector.' });
await writeFile(path.join(directory, 'expected-results.json'), JSON.stringify(expected, null, 2) + '\n');
await writeFile(path.join(directory, '.gitignore'), '.env\nnode_modules/\n');
await writeFile(path.join(directory, 'README.md'), `# KeySentry synthetic test repository

Every credential here is deliberately fabricated and nonfunctional. No value was taken from an account, production system, or provider. Never use these values for authentication.

## Test KeySentry

1. Add this repository's owner/name in Monitoring settings and save.
2. Click Scan repository now. The initial commit adds all fixtures, so the latest-commit scanner can inspect them.
3. Expect six detections, one per file under fixtures/, at default entropy thresholds 3.8 and 4.5. Review expected-results.json for types and source lines.
4. Configured Slack/Discord channels receive real alerts for these fabricated values. Repeated scans show existing findings without sending duplicate alerts.
5. To test a new push, change a fixture value to a different random, nonfunctional value of the same format, commit, and push. Existing unchanged files are not scanned by a latest-commit scan.

## Controls and limits

The clean configuration and repeated-character token should produce no findings. Fake passwords are included as a coverage check: the current scanner does not have password-assignment patterns and should produce no findings for controls/passwords.js. This makes that limitation visible rather than implying complete confidential-data detection.

The application scans changed files in the latest commit, not the entire repository or Git history. Do not create a README-only follow-up commit before your first scan; it would replace the fixture commit as the latest commit.
`);
console.log(`Created verified test fixtures at ${directory}; six expected detections plus clean and password coverage controls.`);
