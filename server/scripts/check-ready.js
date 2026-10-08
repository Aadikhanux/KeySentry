import 'dotenv/config';
import { initDb } from '../services/db.js';
import { getReadiness } from '../services/readiness.js';
import { Octokit } from '@octokit/rest';

await initDb();
const readiness = getReadiness();
console.log(JSON.stringify(readiness, null, 2));
let failed = !readiness.readyForPollingTest;
if (process.argv.includes('--live')) {
  const github = new Octokit({ auth: process.env.GITHUB_TOKEN, request: { timeout: 15000 } });
  for (const name of readiness.watchedRepos) {
    const [owner, repo] = name.split('/');
    try {
      const { data } = await github.repos.get({ owner, repo });
      console.log(`${name}: accessible; default branch ${data.default_branch}`);
    } catch (error) { failed = true; console.error(`${name}: access check failed (HTTP ${error.status || 'network error'})`); }
  }
}
process.exitCode = failed ? 1 : 0;
