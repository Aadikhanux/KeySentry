'use client';

import { Activity, Shield } from 'lucide-react';
import ThreatCard from './ThreatCard';

export default function ThreatFeed({ threats, children, isConnected, query }) {
  return (
    <div className="glassmorphic history-panel flex flex-col relative overflow-hidden">
      {/* Header */}
      <div className="panel-heading">
        <div className="flex items-center space-x-2">
          <Activity className="w-4 h-4 text-soc-muted" />
          <div><h2>Detection history <span className="count-badge">{threats.length}</span></h2><p className="panel-description">Recent findings across your repositories</p></div>
        </div>
        <div className="flex items-center space-x-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className={`status-dot ${isConnected ? 'connected' : ''}`}></span>
          </span>
          <span className="text-xs text-soc-muted">{isConnected ? 'Live' : 'Offline'}</span>
        </div>
      </div>
      {children}

      {/* Feed Content */}
      <div className="history-content">
        {threats.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-soc-muted opacity-50 space-y-4 animate-fade-in">
            <Shield className="w-16 h-16 text-soc-muted/50" />
            <p className="text-sm">{query ? 'No detections match your search.' : 'No detections to display.'}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {threats.map((threat, idx) => (
              <ThreatCard key={threat.id || idx} threat={threat} index={idx} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
