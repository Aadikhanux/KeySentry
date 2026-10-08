'use client';

import { useSocket } from '../hooks/useSocket';
import Header from './Header';
import MetricsRibbon from './MetricsRibbon';
import ThreatFeed from './ThreatFeed';
import SimulateButton from './SimulateButton';
import PRIndicator from './PRIndicator';
import { useState } from 'react';
import Settings from './Settings';
import RepositoryScan from './RepositoryScan';
import { Search, Download, ArrowUpRight, ShieldCheck, SlidersHorizontal } from 'lucide-react';

export default function Dashboard() {
  const { isConnected, threats, stats, prs, simulateAttack, error, loading, hasMore, loadMore } = useSocket();
  const [query, setQuery] = useState('');
  const [severity, setSeverity] = useState('All');
  const filtered = threats.filter(t => (severity === 'All' || t.severity === severity) && `${t.repo} ${t.keyType || t.type} ${t.filePath || t.file} ${t.commit}`.toLowerCase().includes(query.toLowerCase()));
  const exportHistory = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'keysentry-history.json'; link.click(); URL.revokeObjectURL(url);
  };

  return (
    <>
      <Header isConnected={isConnected} />
      
      <main className="dashboard-shell">
        <section className="overview-heading" id="overview">
          <div><p className="eyebrow">YOUR SECURITY WORKSPACE</p><h1>Security overview<span>.</span></h1><p className="overview-description">A clear view of exposed credentials, repository activity, and remediation.</p></div>
          <a href="#monitoring" className="classic-button"><SlidersHorizontal size={16} /> Configure monitoring <ArrowUpRight size={15} /></a>
        </section>
        <MetricsRibbon stats={stats} />
        {error && <p role="alert" className="mb-4 p-3 rounded bg-soc-danger/10 text-soc-danger">{error}</p>}
        
        <div className="dashboard-grid">
          <section id="detections" className="min-w-0">
            <ThreatFeed threats={filtered} isConnected={isConnected} query={query}>
              <div className="history-toolbar">
                <label className="search-field"><Search size={17} /><input aria-label="Search detection history" placeholder="Search detections..." value={query} onChange={e => setQuery(e.target.value)} /></label>
                <select aria-label="Filter severity" value={severity} onChange={e => setSeverity(e.target.value)}><option value="All">All severities</option><option>Critical</option><option>High</option></select>
                <button onClick={exportHistory} className="classic-button" title="Export loaded history"><Download size={15} /><span>Export</span></button>
              </div>
              {loading && <p role="status" className="text-soc-muted px-5 pb-3 text-sm">Loading detection history...</p>}
            </ThreatFeed>
            {hasMore && <button onClick={loadMore} className="mt-3 text-soc-accent p-2">Load older detections</button>}
          </section>
          
          <aside className="dashboard-aside">
            <div className="workspace-note"><div className="note-icon"><ShieldCheck size={20} /></div><p className="eyebrow">CONNECTED PROTECTION</p><h3>Stay ahead of exposure.</h3><p>Review findings, trace their source, and rotate exposed credentials.</p><div className="note-footer"><span className={`status-dot ${isConnected ? 'connected' : ''}`} />{isConnected ? 'Live updates connected' : 'Waiting for connection'}</div></div>
            <div id="monitoring"><Settings /></div>
            <RepositoryScan />
            <SimulateButton onSimulate={simulateAttack} />
            <PRIndicator prs={prs} />
          </aside>
        </div>
        
        <footer className="dashboard-footer">
          <span>KeySentry &copy; {new Date().getFullYear()}</span><span>Repository security, thoughtfully monitored.</span>
        </footer>
      </main>
    </>
  );
}
