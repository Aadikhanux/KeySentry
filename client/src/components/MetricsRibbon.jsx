'use client';
import { GitCommit, AlertTriangle, ShieldCheck, Timer } from 'lucide-react';
export default function MetricsRibbon({ stats }) {
  const metrics = [
    { label: 'Commits scanned', value: stats.scannedCommits, description: 'Processed by the detection pipeline', icon: GitCommit, tone: 'neutral' },
    { label: 'Affected repositories', value: stats.compromisedRepos, description: 'Repositories with recorded findings', icon: AlertTriangle, tone: 'warning' },
    { label: 'Secrets redacted', value: stats.redactedSecrets, description: 'Reported remediation count', icon: ShieldCheck, tone: 'success' },
    { label: 'Average scan time', value: Math.round(stats.avgLatencyMs || 0), description: 'File fetch and detection latency', icon: Timer, tone: 'neutral', unit: 'ms' }
  ];
  return <section className="metrics-grid" aria-label="Security metrics">{metrics.map(({ label, value, description, icon: Icon, tone, unit }) => <article key={label} className={`metric-card metric-${tone}`}><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={17} strokeWidth={1.7} /></span></div><div className="metric-value">{(value || 0).toLocaleString()}<span>{unit}</span></div><p>{description}</p></article>)}</section>;
}
