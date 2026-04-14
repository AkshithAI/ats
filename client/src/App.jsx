import { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './services/authContext';
import Dashboard from './pages/Dashboard';
import JobPipeline from './pages/JobPipeline';
import ApplicantStatus from './pages/ApplicantStatus';
import Login from './pages/Login';
import { SparklesIcon, BuildingIcon, UserIcon } from './components/Icons';
import './index.css';
import './App.css';

/**
 * Simple hash-based router — no extra dependencies.
 * Routes:
 *   #/login                  → Login / Register
 *   #/dashboard/:companyId   → Company Dashboard (admin)
 *   #/pipeline/:jobId        → Job Pipeline Detail (admin)
 *   #/status/:applicationId  → Applicant Status (user)
 *   #/status                 → Applicant Status (lookup)
 */
function parseRoute() {
  const hash = window.location.hash.replace('#', '') || '/';
  const parts = hash.split('/').filter(Boolean);

  if (parts[0] === 'login') {
    return { page: 'login' };
  }
  if (parts[0] === 'dashboard' && parts[1]) {
    return { page: 'dashboard', companyId: parts[1] };
  }
  if (parts[0] === 'pipeline' && parts[1]) {
    return { page: 'pipeline', jobId: parts[1] };
  }
  if (parts[0] === 'status') {
    return { page: 'status', applicationId: parts[1] || null };
  }

  return { page: 'landing' };
}

function AppContent() {
  const { user, loading, logout, isAdmin } = useAuth();
  const [route, setRoute] = useState(parseRoute());

  useEffect(() => {
    const handleHashChange = () => setRoute(parseRoute());
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Redirect unauthenticated users to login for protected routes
  useEffect(() => {
    if (!loading && !user && route.page !== 'login' && route.page !== 'landing') {
      window.location.hash = '#/login';
    }
  }, [loading, user, route.page]);

  const navigate = (page, id) => {
    if (page === 'login') {
      window.location.hash = '#/login';
    } else if (page === 'dashboard') {
      window.location.hash = id ? `#/dashboard/${id}` : '#/';
    } else if (page === 'pipeline') {
      window.location.hash = `#/pipeline/${id}`;
    } else if (page === 'status') {
      window.location.hash = id ? `#/status/${id}` : '#/status';
    } else {
      window.location.hash = '#/';
    }
  };

  if (loading) {
    return (
      <div className="app-container">
        <div className="loading-container" style={{ minHeight: '100vh' }}>
          <div className="spinner" />
          <p>Loading...</p>
        </div>
      </div>
    );
  }

  // Login / Register page (no header)
  if (route.page === 'login' || (!user && route.page !== 'login')) {
    return (
      <div className="app-container">
        <Login onNavigate={navigate} />
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header" id="app-header">
        <div className="app-logo" onClick={() => {
          navigate('landing');
        }}>
          <div className="app-logo-icon"><SparklesIcon size={20} /></div>
          HirePipe
        </div>
        <nav className="app-nav">
          {isAdmin() && user.company_id && (
            <a
              href={`#/dashboard/${user.company_id}`}
              className={route.page === 'dashboard' ? 'active' : ''}
            >
              Dashboard
            </a>
          )}
          {!isAdmin() && (
            <a
              href="#/status"
              className={route.page === 'status' ? 'active' : ''}
            >
              My Applications
            </a>
          )}
          <div className="app-nav-user" style={{
            display: 'flex', alignItems: 'center', gap: 'var(--space-sm)',
            borderLeft: '1px solid var(--bg-glass-border)',
            paddingLeft: 'var(--space-md)', marginLeft: 'var(--space-sm)'
          }}>
            {user ? (
            <>
              <span style={{
                fontSize: 'var(--font-xs)',
                color: 'var(--text-muted)',
                display: 'flex', alignItems: 'center', gap: '4px'
              }}>
                <span style={{
                  background: user.role === 'admin' ? 'var(--accent-gradient)' : 'var(--color-active)',
                  color: 'white',
                  padding: '1px 6px',
                  borderRadius: 'var(--radius-full)',
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}>
                  {user.role}
                </span>
                {user.name}
              </span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => { logout(); navigate('login'); }}
                id="logout-btn"
                style={{ fontSize: 'var(--font-xs)', marginLeft: 'var(--space-md)' }}
              >
                Logout
              </button>
            </>
            ) : (
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => navigate('login')}
                id="login-btn"
                style={{ fontSize: 'var(--font-xs)' }}
              >
                Login
              </button>
            )}
          </div>
        </nav>
      </header>

      {/* Page Content */}
      <main className="page-content">
        {route.page === 'landing' && (
          <LandingPage onNavigate={navigate} user={user} />
        )}
        {route.page === 'dashboard' && (
          <Dashboard
            companyId={route.companyId}
            onNavigate={navigate}
          />
        )}
        {route.page === 'pipeline' && (
          <JobPipeline
            jobId={route.jobId}
            onNavigate={(page, id) => {
              if (page === 'dashboard') {
                window.history.back();
              } else {
                navigate(page, id);
              }
            }}
          />
        )}
        {route.page === 'status' && (
          <ApplicantStatus
            initialAppId={route.applicationId}
          />
        )}
      </main>
    </div>
  );
}

function LandingPage({ onNavigate, user }) {
  const { isAdmin, refreshUser } = useAuth();
  const [companyId, setCompanyId] = useState('');
  const [creating, setCreating] = useState(false);
  const [companyName, setCompanyName] = useState('');

  const handleGoToDashboard = (e) => {
    e.preventDefault();
    if (companyId.trim()) {
      onNavigate('dashboard', companyId.trim());
    }
  };

  const handleCreateCompany = async (e) => {
    e.preventDefault();
    if (!companyName.trim()) return;
    setCreating(true);
    try {
      const data = await import('./services/api').then(m => m.api.createCompany({ name: companyName }));
      // Refresh the auth context so user.company_id is updated
      // (the server linked this admin to the new company)
      await refreshUser();
      onNavigate('dashboard', data.id);
    } catch (err) {
      console.error(err);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="landing animate-in" id="landing-page">
      <div className="landing-hero">
        <h1 className="landing-title">
          <span className="landing-gradient">Lightweight</span> Hiring Pipeline
        </h1>
        <p className="landing-subtitle">
          Manage job applications, waitlists, and automated promotions for small engineering teams.
          No spreadsheets. No complexity.
        </p>
      </div>

      <div className="landing-cards">
        {isAdmin() && (
          <div className="glass-card-static landing-card">
            <h3><BuildingIcon size={24} style={{ verticalAlign: 'text-bottom', marginRight: '8px' }} /> Company Dashboard</h3>
            <p>Enter your company ID to access the dashboard</p>
            <form onSubmit={handleGoToDashboard} className="landing-form">
              <input
                className="form-input"
                type="text"
                placeholder="Company UUID"
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                id="company-id-input"
              />
              <button className="btn btn-primary" type="submit" disabled={!companyId.trim()} id="go-dashboard-btn">
                Go →
              </button>
            </form>
            <div className="landing-divider">or</div>
            <form onSubmit={handleCreateCompany} className="landing-form">
              <input
                className="form-input"
                type="text"
                placeholder="New Company Name"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                id="company-name-input"
              />
              <button className="btn btn-ghost" type="submit" disabled={creating || !companyName.trim()} id="create-company-btn">
                {creating ? 'Creating...' : 'Create'}
              </button>
            </form>
          </div>
        )}

        {!isAdmin() && (
          <div className="glass-card-static landing-card">
            <h3><UserIcon size={24} style={{ verticalAlign: 'text-bottom', marginRight: '8px' }} /> Applicant Portal</h3>
            <p>Check your application status, queue position, and respond to promotions</p>
            <button className="btn btn-primary btn-lg" onClick={() => onNavigate('status')} id="check-status-btn" style={{ width: '100%', marginTop: 'var(--space-md)' }}>
              Check Application Status
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
