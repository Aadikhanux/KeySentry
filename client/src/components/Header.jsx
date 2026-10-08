'use client';
import { Shield, ArrowUpRight } from 'lucide-react';
export default function Header({ isConnected }) {
  return <header className="classic-header"><div className="header-inner">
    <a href="#overview" className="brand"><span className="brand-mark"><Shield size={21} strokeWidth={1.7} /></span><span>KeySentry<span className="brand-subtitle">SECURITY CONSOLE</span></span></a>
    <nav aria-label="Main navigation" className="header-nav"><a className="active" href="#overview">Overview</a><a href="#detections">Detections</a><a href="#monitoring">Monitoring <ArrowUpRight size={12} /></a></nav>
    <div className="header-status"><span className={`status-dot ${isConnected ? 'connected' : ''}`} /><span>{isConnected ? 'System connected' : 'Connecting...'}</span><span className="workspace-avatar" title="Local workspace">KS</span></div>
  </div></header>;
}
