import { getDb } from './db.js';

export function getReadiness() {
  const config = getDb().data.config || {};
  const watchedRepos = config.watchedRepos?.length ? config.watchedRepos : (process.env.WATCHED_REPOS || '').split(',').map(r => r.trim()).filter(Boolean);
  const githubToken = Boolean(process.env.GITHUB_TOKEN);
  const signingSecret = Boolean(process.env.GITHUB_WEBHOOK_SECRET);
  const alerts = { discord: Boolean(config.discordWebhook || process.env.DISCORD_WEBHOOK_URL), slack: Boolean(config.slackWebhook || process.env.SLACK_WEBHOOK_URL) };
  const missing = [];
  if (!watchedRepos.length) missing.push('Add an owner/repository in Monitoring settings');
  if (!alerts.discord && !alerts.slack) missing.push('Configure a Discord or Slack webhook URL');
  return {
    readyForPollingTest: missing.length === 0,
    readyForWebhookTest: missing.length === 0 && signingSecret,
    githubTokenConfigured: githubToken,
    webhookSecretConfigured: signingSecret,
    watchedRepos,
    alerts,
    missing,
    notes: [!githubToken ? 'Public repositories can be read without a token; private repositories require one and anonymous rate limits are lower.' : 'Token permissions and repository access need live verification.', 'GitHub webhook testing requires a reachable HTTPS endpoint; localhost is not reachable from GitHub.'],
    liveDeliveryVerified: false,
    queue: { pending: (getDb().data.pendingPushes || []).filter(job => job.attempts < 5).length, failed: (getDb().data.pendingPushes || []).filter(job => job.attempts >= 5).length }
  };
}
