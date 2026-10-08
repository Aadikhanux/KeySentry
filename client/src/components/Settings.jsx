'use client';

import { useEffect, useState } from 'react';

export default function Settings() {
  const [config, setConfig] = useState(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [readiness, setReadiness] = useState(null);
  const url = process.env.NEXT_PUBLIC_SOCKET_URL || '';
  useEffect(() => {
    fetch(`${url}/api/readiness`).then(r => r.json()).then(setReadiness).catch(() => {});
    fetch(`${url}/api/config`).then(response => {
      if (!response.ok) throw new Error('Settings unavailable');
      return response.json();
    }).then(setConfig).catch(error => setMessage(error.message));
  }, [url]);
  const save = async event => {
    event.preventDefault(); setSaving(true); setMessage('');
    try {
      const response = await fetch(`${url}/api/config`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save settings');
      setMessage('Monitoring settings saved.');
      window.dispatchEvent(new Event('keysentry-settings-saved'));
      const status = await fetch(`${url}/api/readiness`);
      if (status.ok) setReadiness(await status.json());
    } catch (error) { setMessage(error.message); }
    finally { setSaving(false); }
  };
  return <details className="glassmorphic settings-panel p-5">
    <summary className="cursor-pointer text-white font-semibold">Monitoring settings</summary>
    {readiness && <div className="mt-3 text-xs text-soc-muted"><p className={readiness.readyForPollingTest ? 'text-soc-accent' : 'text-soc-warning'}>{readiness.readyForPollingTest ? 'Configured for live polling tests' : 'Live test setup incomplete'}</p>{readiness.missing.map(item => <p key={item} className="mt-1">{item}</p>)}</div>}
    {config && <form onSubmit={save} className="mt-4 grid gap-4">
      <label className="text-sm text-soc-muted">Repositories (one per line)
        <textarea className="block w-full mt-1 bg-black/30 rounded border border-white/10 p-2 text-white" rows={3} value={config.watchedRepos.join('\n')} onChange={e => setConfig({ ...config, watchedRepos: e.target.value.split('\n').map(s => s.trim()).filter(Boolean) })} placeholder="owner/repository" />
      </label>
      <div className="flex gap-4">
        {['entropyThreshold', 'criticalEntropyThreshold'].map(key => <label key={key} className="text-sm text-soc-muted">{key === 'entropyThreshold' ? 'High entropy' : 'Critical entropy'}<input type="number" min="0.1" max="8" step="0.1" required value={config[key]} onChange={e => setConfig({ ...config, [key]: Number(e.target.value) })} className="block w-full mt-1 bg-black/30 border border-white/10 rounded p-2 text-white" /></label>)}
      </div>
      {['discord', 'slack'].map(channel => <label key={channel} className="text-sm text-soc-muted capitalize">{channel} webhook URL<input type="password" autoComplete="off" value={config[`${channel}Webhook`]} onChange={e => setConfig({ ...config, [`${channel}Webhook`]: e.target.value })} className="block w-full mt-1 bg-black/30 border border-white/10 rounded p-2 text-white" placeholder="https://..." /></label>)}
      <div className="text-xs text-soc-muted leading-relaxed"><p>Need a Slack app? Download the KeySentry manifest, create an app from it, then add an incoming webhook to your channel.</p><div className="flex flex-wrap gap-3 mt-2"><a className="text-soc-accent underline" href="/slack-app-manifest.json" download>Download Slack manifest</a><a className="text-soc-accent underline" href="https://api.slack.com/apps" target="_blank" rel="noopener noreferrer">Create Slack app</a></div></div>
      <p className="text-xs text-soc-muted">Alert URLs can also be supplied in the server environment. GitHub credentials and webhook signing secret are configured in server/.env.</p>
      <button disabled={saving} className="rounded bg-soc-accent/20 text-soc-accent py-2 disabled:opacity-50">{saving ? 'Saving...' : 'Save settings'}</button>
    </form>}
    {message && <p role="status" className="mt-3 text-sm text-soc-info">{message}</p>}
  </details>;
}
