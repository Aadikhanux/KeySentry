'use client';
import { useEffect, useState } from 'react';
import { GitBranch, Loader2 } from 'lucide-react';

export default function RepositoryScan() {
  const [repos, setRepos] = useState([]);
  const [repo, setRepo] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () => fetch('/api/readiness').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(data => { setRepos(data.watchedRepos); setRepo(current => data.watchedRepos.includes(current) ? current : data.watchedRepos[0] || ''); }).catch(() => setError('Could not load repositories.'));
    load(); window.addEventListener('keysentry-settings-saved', load);
    return () => window.removeEventListener('keysentry-settings-saved', load);
  }, []);
  const scan = async () => {
    setBusy(true); setError(''); setResult(null);
    try {
      const response = await fetch('/api/scan-repository', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repo }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Scan failed');
      setResult(data);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <section className="glassmorphic p-5 space-y-3"><p className="eyebrow">LIVE GITHUB SCAN</p><h3 className="text-white font-semibold">Scan your repository</h3><p className="text-sm text-soc-muted">Check added and changed files in the latest commit now.</p>
    <select aria-label="Repository to scan" className="w-full bg-soc-bg border border-soc-border rounded p-2 text-xs" value={repo} onChange={e => setRepo(e.target.value)} disabled={busy || !repos.length}>{!repos.length && <option value="">Add a repository in settings</option>}{repos.map(name => <option key={name}>{name}</option>)}</select>
    <button onClick={scan} disabled={busy || !repo} className="classic-button w-full disabled:opacity-50">{busy ? <Loader2 size={16} className="animate-spin" /> : <GitBranch size={16} />}{busy ? 'Scanning repository...' : 'Scan repository now'}</button>
    {error && <p role="alert" className="text-xs text-soc-danger">{error}</p>}
    {result && <div role="status" className="text-xs text-soc-muted space-y-2"><p className="text-soc-accent">{result.findings ? `${result.findings} finding(s) in this commit` : 'No matching secrets found in this commit.'}</p><p>{result.repo} · {result.commit.slice(0, 7)}</p><p>Completed: {new Date(result.scannedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>{result.alreadyScanned && <p>This commit was already processed. Existing results shown; alerts were not resent.</p>}</div>}
  </section>;
}
