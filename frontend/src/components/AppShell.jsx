import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ScanSearch,
  Database,
  FileBarChart2,
  LogOut,
  Menu,
  X,
  Home,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { API_BASE } from '../utils/mediaHelpers';
import BrandLogo from './BrandLogo';
import ThemeToggle from './ThemeToggle';
import './AppShell.css';

const AppShell = ({ user, title, subtitle, actions, children }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [apiStatus, setApiStatus] = useState('checking'); // 'online' | 'offline' | 'checking'
  const location = useLocation();
  const navigate = useNavigate();

  const hasResults = useMemo(() => {
    void location.pathname;
    try {
      const rawMatches = localStorage.getItem('framelens_results');
      const parsedMatches = rawMatches ? JSON.parse(rawMatches) : [];
      return Array.isArray(parsedMatches) && parsedMatches.length > 0;
    } catch {
      return false;
    }
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    const checkHealth = async () => {
      try {
        const res = await fetch(`${API_BASE}/health`);
        if (!active) return;
        setApiStatus(res.ok ? 'online' : 'offline');
      } catch {
        if (active) setApiStatus('offline');
      }
    };
    checkHealth();
    const timer = setInterval(checkHealth, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate('/');
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const userInitial = user?.email ? user.email.charAt(0).toUpperCase() : 'U';

  return (
    <div className="fl-shell">
      <div
        className={`fl-sidebar-backdrop ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside className={`fl-sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Workspace navigation">
        <div className="fl-sidebar-header">
          <Link to="/" className="fl-sidebar-brand">
            <BrandLogo size={26} />
          </Link>
          <button
            type="button"
            className="fl-icon-btn fl-sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="fl-sidebar-nav">
          <span className="fl-sidebar-section-label">Operations</span>

          <Link
            to="/dashboard"
            className={`fl-sidebar-link ${location.pathname === '/dashboard' ? 'active' : ''}`}
            onClick={() => setSidebarOpen(false)}
          >
            <ScanSearch size={18} />
            <span>Scan &amp; Monitor</span>
          </Link>

          <Link
            to="/results"
            className={`fl-sidebar-link ${location.pathname === '/results' ? 'active' : ''} ${
              !hasResults ? 'disabled' : ''
            }`}
            aria-disabled={!hasResults}
            title={hasResults ? 'View latest scan results' : 'Run a scan first to view results'}
            onClick={() => setSidebarOpen(false)}
          >
            <FileBarChart2 size={18} />
            <span>Detection Results</span>
            {hasResults && <span className="fl-sidebar-badge">Ready</span>}
          </Link>

          <Link
            to="/dataset"
            className={`fl-sidebar-link ${location.pathname === '/dataset' ? 'active' : ''}`}
            onClick={() => setSidebarOpen(false)}
          >
            <Database size={18} />
            <span>Protected Assets</span>
          </Link>

          <span className="fl-sidebar-section-label" style={{ marginTop: '1rem' }}>
            Platform
          </span>

          <Link to="/" className="fl-sidebar-link" onClick={() => setSidebarOpen(false)}>
            <Home size={18} />
            <span>Product Overview</span>
          </Link>
        </nav>

        <div className="fl-sidebar-footer">
          <div className="fl-health-pill" title={`Backend API: ${API_BASE}`}>
            <span className={`fl-health-dot ${apiStatus}`} />
            <span>
              {apiStatus === 'online'
                ? 'Detection API Online'
                : apiStatus === 'offline'
                  ? 'API Unreachable'
                  : 'Checking API...'}
            </span>
          </div>

          <div className="fl-user-card">
            <div className="fl-user-avatar" aria-hidden="true">
              {userInitial}
            </div>
            <div className="fl-user-meta">
              <div className="fl-user-email" title={user?.email || ''}>
                {user?.email || 'Authenticated User'}
              </div>
              <div className="fl-user-role">Rights Operator</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="fl-icon-btn"
              style={{ width: 30, height: 30 }}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      <div className="fl-main-col">
        <header className="fl-topbar">
          <div className="fl-topbar-left">
            <button
              type="button"
              className="fl-icon-btn fl-mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>
            <div style={{ minWidth: 0 }}>
              <h1 className="fl-topbar-title">{title}</h1>
              {subtitle && <p className="fl-topbar-subtitle">{subtitle}</p>}
            </div>
          </div>

          <div className="fl-topbar-actions">
            {actions}
            <ThemeToggle />
          </div>
        </header>

        <main className="fl-workspace-content fl-page-enter">{children}</main>
      </div>
    </div>
  );
};

export default AppShell;
