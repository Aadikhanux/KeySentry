import crypto from 'node:crypto';
import { getDb } from './db.js';
import { processWebhookPush } from './githubService.js';

let draining = false;
export async function enqueuePush(payload) {
  const db = getDb();
  db.data.pendingPushes ||= [];
  const entry = {
    id: crypto.randomUUID(), attempts: 0, nextAttempt: 0,
    payload: {
      ref: payload.ref,
      repository: { full_name: payload.repository.full_name, default_branch: payload.repository.default_branch },
      commits: payload.commits.map(c => ({ id: c.id, timestamp: c.timestamp || null, author: { name: c.author?.name || 'Unknown' }, added: c.added || [], modified: c.modified || [] }))
    }
  };
  db.data.pendingPushes.push(entry);
  await db.write();
  return entry.id;
}

export async function drainPushQueue(io, processor = processWebhookPush) {
  if (draining) return;
  draining = true;
  const db = getDb();
  try {
    for (const entry of [...(db.data.pendingPushes || [])]) {
      if (entry.nextAttempt > Date.now() || entry.attempts >= 5) continue;
      try {
        await processor(entry.payload, io);
        db.data.pendingPushes = db.data.pendingPushes.filter(item => item.id !== entry.id);
      } catch (error) {
        entry.attempts++;
        entry.nextAttempt = Date.now() + Math.min(300000, 15000 * 2 ** (entry.attempts - 1));
        entry.lastErrorStatus = error.status || 'processing-error';
        console.error(`Push ${entry.id} failed; attempt ${entry.attempts}/5`);
      }
      await db.write();
    }
  } finally { draining = false; }
}
