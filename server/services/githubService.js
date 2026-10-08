import { Octokit } from '@octokit/rest';
import { scanContent } from './detector.js';
import { getDb } from './db.js';
import { autoRemediateCommit } from './remediator.js';
import { dispatchAlerts } from './notifier.js';
import crypto from 'crypto';

let processing = Promise.resolve();

export async function scanRepositoryNow(repoFullName, io, github = new Octokit({ auth: process.env.GITHUB_TOKEN, request: { timeout: 15000 } })) {
  const [owner, repo] = repoFullName.split('/');
  const { data: repository } = await github.repos.get({ owner, repo });
  const { data: latest } = await github.repos.getCommit({ owner, repo, ref: repository.default_branch });
  const files = await github.paginate(github.repos.getCommit, { owner, repo, ref: latest.sha, per_page: 100 }, response => response.data.files || []);
  const db = getDb();
  const alreadyScanned = (db.data.processedCommits || []).includes(`${repoFullName}:${latest.sha}`);
  await processWebhookPush({ repository: { full_name: repoFullName, default_branch: repository.default_branch }, commits: [{ id: latest.sha, timestamp: latest.commit.committer?.date || latest.commit.author?.date, author: latest.commit.author, added: files.filter(f => f.status === 'added').map(f => f.filename), modified: files.filter(f => ['modified', 'renamed', 'copied', 'changed'].includes(f.status)).map(f => f.filename) }] }, io, github);
  const findings = db.data.threats.filter(t => t.repo === repoFullName && t.commit === latest.sha && t.source === 'github');
  return { repo: repoFullName, commit: latest.sha, scannedAt: new Date().toISOString(), files: files.filter(f => f.status !== 'removed').length, findings: findings.length, alreadyScanned };
}

export async function fetchFileContent(owner, repo, path, ref, octokit = new Octokit({ auth: process.env.GITHUB_TOKEN, request: { timeout: 15000 } })) {
  try {
    const response = await octokit.repos.getContent({
      owner,
      repo,
      path,
      ref
    });
    if (response.data && response.data.content) {
      return Buffer.from(response.data.content, 'base64').toString('utf8');
    }
    throw new Error('File content unavailable');
  } catch (error) {
    console.error(`Error fetching file content for ${owner}/${repo}/${path} at ${ref}: ${error.message}`);
    throw error;
  }
}

export function processWebhookPush(payload, io, github) {
  const task = processing.then(() => processPush(payload, io, github));
  processing = task.catch(() => {});
  return task;
}

async function processPush(payload, io, github) {
  const findings = [];
  const db = getDb();
  const repoFullName = payload.repository.full_name;
  const [owner, repo] = repoFullName.split('/');
  
  const binaryExtensions = ['.png', '.jpg', '.jpeg', '.gif', '.ico', '.woff', '.woff2', '.pdf'];

  for (const commit of (payload.commits || [])) {
    db.data.processedCommits ||= [];
    const commitKey = `${repoFullName}:${commit.id}`;
    if (db.data.processedCommits.includes(commitKey)) continue;
    const filesToScan = [...new Set([...(commit.added || []), ...(commit.modified || [])])];
    
    for (const filePath of filesToScan) {
      if (binaryExtensions.some(ext => filePath.toLowerCase().endsWith(ext))) continue;
      if (/(^|\/)(node_modules|dist|build)\//i.test(filePath) || /(?:package-lock\.json|\.map|\.min\.js)$/i.test(filePath)) continue;
      
      const startTime = Date.now();
      const content = await fetchFileContent(owner, repo, filePath, commit.id, github);
      if (!content) continue;
      
      const fileFindings = scanContent(content, filePath);
      
      for (const finding of fileFindings) {
        const latency = Date.now() - startTime;
        const threat = {
          ...finding,
          id: crypto.randomUUID(),
          source: 'github',
          repo: repoFullName,
          commit: commit.id,
          author: commit.author ? commit.author.name : 'Unknown',
          latencyMs: latency,
          timestamp: new Date().toISOString(),
          commitTimestamp: commit.timestamp || commit.author?.date || null,
          status: 'Open'
        };
        if (db.data.threats.some(t => t.repo === repoFullName && t.commit === commit.id && t.filePath === filePath && t.line === finding.line && t.keyType === finding.keyType)) continue;
        
        db.data.threats.push(threat);
        db.data.stats.totalLatencyMs += latency;
        db.data.stats.avgLatencyMs = db.data.stats.totalLatencyMs / db.data.threats.filter(t => t.source !== 'simulation').length;
        
        db.data.stats.compromisedRepos = new Set(db.data.threats.filter(t => t.source === 'github').map(t => t.repo)).size;
        
        await db.write();
        findings.push(threat);
        if (io) {
          io.emit('new-threat', threat);
        }
        
        // Record delivery before acknowledging the processed commit.
        {
          const result = await dispatchAlerts(threat);
          threat.alertStatus = result.status;
          threat.alertChannels = result.channels || {};
          await db.write();
          io?.emit('threat-update', threat);
        }
        
        // Trigger auto-remediation if Critical/High and enabled
        if (db.data.config?.autoRemediate === true && process.env.ENABLE_AUTO_REMEDIATION === 'true') {
          const rawFinding = scanContent(content, filePath, true).find(f => f.line === finding.line && f.keyType === finding.keyType);
          autoRemediateCommit(repoFullName, filePath, payload.ref?.replace('refs/heads/', '') || payload.repository.default_branch || 'main', rawFinding?.rawSecret, finding.keyType)
            .then(prResult => {
               if (prResult) { threat.prUrl = prResult.prUrl; db.write().catch(console.error); }
               if (prResult && io) {
                 io.emit('pr-created', {
                   repo: repoFullName,
                   branch: prResult.branch,
                   number: prResult.prNumber,
                   url: prResult.prUrl
                 });
               }
            })
            .catch(err => console.error(err));
        }
      }
    }
    db.data.processedCommits.push(commitKey);
    db.data.stats.scannedCommits += 1;
    await db.write();
    io?.emit('stats-update', db.data.stats);
  }
  
  return findings;
}

export async function startPollingWorker(io, intervalMs = 15000) {
  const lastSeenSha = new Map(Object.entries(getDb().data.pollingCursors || {}));
  const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN, request: { timeout: 15000 } });
  
  let busy = false;
  const poll = async () => {
    if (busy) return;
    busy = true;
    try {
    const db = getDb();
    
    // Read from DB config, fallback to ENV for backwards compat
    let watchedRepos = db.data.config?.watchedRepos || [];
    if (watchedRepos.length === 0 && process.env.WATCHED_REPOS) {
      watchedRepos = process.env.WATCHED_REPOS.split(',').map(r => r.trim()).filter(r => r);
    }
    
    for (const repoFullName of watchedRepos) {
      const [owner, repo] = repoFullName.split('/');
      if (!owner || !repo) continue;
      
      try {
        const previousSha = lastSeenSha.get(repoFullName);
        const commits = [];
        for (let page = 1; ; page++) {
          const { data: batch } = await octokit.repos.listCommits({ owner, repo, per_page: 100, page });
          commits.push(...batch);
          if (!previousSha || batch.some(c => c.sha === previousSha) || batch.length < 100) break;
        }
        
        if (commits.length === 0) continue;
        
        const latestSha = commits[0].sha;
        
        if (previousSha !== latestSha) {
          const newCommits = [];
          for (const c of commits) {
            if (!previousSha && newCommits.length === 1) break;
            if (c.sha === previousSha) break;
            
            const filePages = await octokit.paginate(octokit.repos.getCommit, { owner, repo, ref: c.sha, per_page: 100 }, response => response.data.files || []);
            const commitDetail = { sha: c.sha, commit: c.commit, files: filePages };
            
            newCommits.push({
              id: commitDetail.sha,
              author: commitDetail.commit.author,
              timestamp: commitDetail.commit.committer?.date || commitDetail.commit.author?.date || null,
              added: commitDetail.files.filter(f => f.status === 'added').map(f => f.filename),
              modified: commitDetail.files.filter(f => ['modified', 'renamed', 'copied', 'changed'].includes(f.status)).map(f => f.filename)
            });
          }
          
          if (newCommits.length > 0) {
            const payload = {
              repository: { full_name: repoFullName },
              commits: newCommits.reverse()
            };
            await processWebhookPush(payload, io);
          }
        }
        
        lastSeenSha.set(repoFullName, latestSha);
        db.data.pollingCursors ||= {};
        db.data.pollingCursors[repoFullName] = latestSha;
        await db.write();
        
      } catch (error) {
        console.error(`Error polling repository ${repoFullName}: ${error.message}`);
      }
    }
    } finally { busy = false; }
  };
  poll().catch(console.error);
  return setInterval(() => poll().catch(console.error), intervalMs);
}
