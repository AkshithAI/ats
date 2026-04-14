import { useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../services/authContext';
import { SparklesIcon, UserIcon, BuildingIcon, AlertTriangleIcon } from '../components/Icons';
import './Login.css';

export default function Login({ onNavigate }) {
  const { login } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [form, setForm] = useState({
    email: '',
    password: '',
    name: '',
    role: 'user',
    company_id: '',
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      let result;
      if (mode === 'login') {
        result = await api.login({ email: form.email, password: form.password });
      } else {
        const regData = {
          email: form.email,
          password: form.password,
          name: form.name,
          role: form.role,
        };
        if (form.role === 'admin' && form.company_id.trim()) {
          regData.company_id = form.company_id.trim();
        }
        result = await api.register(regData);
      }

      login(result.token, result.user);

      // Redirect based on role
      if (result.user.role === 'admin' && result.user.company_id) {
        onNavigate('dashboard', result.user.company_id);
      } else if (result.user.role === 'admin') {
        onNavigate('landing');
      } else {
        onNavigate('status');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page animate-in" id="login-page">
      <div className="auth-card">
        <div className="auth-card-inner">
          {/* Logo */}
          <div className="auth-logo">
            <div className="auth-logo-icon"><SparklesIcon size={24} /></div>
            <h2>HirePipe</h2>
            <p>{mode === 'login' ? 'Sign in to your account' : 'Create a new account'}</p>
          </div>

          {/* Tabs */}
          <div className="auth-tabs" id="auth-tabs">
            <button
              className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
              onClick={() => { setMode('login'); setError(null); }}
              id="tab-login"
            >
              Sign In
            </button>
            <button
              className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
              onClick={() => { setMode('register'); setError(null); }}
              id="tab-register"
            >
              Register
            </button>
          </div>

          {/* Error */}
          {error && (
            <div className="auth-error" id="auth-error">
              <AlertTriangleIcon size={16} style={{ display: 'inline', marginRight: '8px' }} /> {error}
            </div>
          )}

          {/* Form */}
          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input
                  className="form-input"
                  type="text"
                  placeholder="John Doe"
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  required
                  id="input-name"
                />
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input
                className="form-input"
                type="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                required
                id="input-email"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Password</label>
              <input
                className="form-input"
                type="password"
                placeholder={mode === 'register' ? 'Min 6 characters' : '••••••••'}
                value={form.password}
                onChange={(e) => updateField('password', e.target.value)}
                required
                minLength={mode === 'register' ? 6 : undefined}
                id="input-password"
              />
            </div>

            {mode === 'register' && (
              <>
                <div className="form-group">
                  <label className="form-label">Role</label>
                  <div className="role-selector" id="role-selector">
                    <div
                      className={`role-option ${form.role === 'user' ? 'selected' : ''}`}
                      onClick={() => updateField('role', 'user')}
                      id="role-user"
                    >
                      <div className="role-option-icon"><UserIcon size={20} /></div>
                      <div className="role-option-label">Candidate</div>
                      <div className="role-option-desc">Apply to jobs</div>
                    </div>
                    <div
                      className={`role-option ${form.role === 'admin' ? 'selected' : ''}`}
                      onClick={() => updateField('role', 'admin')}
                      id="role-admin"
                    >
                      <div className="role-option-icon"><BuildingIcon size={20} /></div>
                      <div className="role-option-label">Admin</div>
                      <div className="role-option-desc">Manage hiring</div>
                    </div>
                  </div>
                </div>

                {form.role === 'admin' && (
                  <div className="form-group">
                    <label className="form-label">Company ID (optional)</label>
                    <input
                      className="form-input"
                      type="text"
                      placeholder="Link to an existing company UUID"
                      value={form.company_id}
                      onChange={(e) => updateField('company_id', e.target.value)}
                      id="input-company-id"
                    />
                  </div>
                )}
              </>
            )}

            <button
              className="btn btn-primary auth-submit"
              type="submit"
              disabled={loading}
              id="auth-submit-btn"
            >
              {loading
                ? (mode === 'login' ? 'Signing in...' : 'Creating account...')
                : (mode === 'login' ? 'Sign In' : 'Create Account')
              }
            </button>
          </form>

          {/* Demo credentials */}
          <div className="auth-demo" id="demo-credentials">
            <div className="auth-demo-title">Demo Accounts</div>
            <div className="auth-demo-row">
              <span><BuildingIcon size={14} style={{ display: 'inline', marginRight: '4px' }} /> Admin:</span>
              <span><code>admin@acme.com</code> / <code>admin123</code></span>
            </div>
            <div className="auth-demo-row">
              <span><UserIcon size={14} style={{ display: 'inline', marginRight: '4px' }} /> User:</span>
              <span><code>alice@example.com</code> / <code>user123</code></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
