const API_BASE = '/api';

/**
 * Get the stored auth token from localStorage.
 */
function getToken() {
  return localStorage.getItem('ats_token');
}

/**
 * Core request function — auto-attaches JWT Bearer token.
 * On 401 response, clears auth state and redirects to login.
 *
 * Options:
 *   - method, body, headers (standard fetch options)
 *   - skipAuthRedirect: if true, don't clear token/redirect on 401
 *     (used by background polling to avoid cascading logouts)
 */
async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const config = {
    ...options,
    headers,
  };

  if (options.body && typeof options.body === 'object') {
    config.body = JSON.stringify(options.body);
  }

  const res = await fetch(`${API_BASE}${path}`, config);

  // If unauthorized, redirect to login
  if (res.status === 401) {
    // Only clear auth state and redirect if this is NOT a background
    // polling request. Background polling uses skipAuthRedirect.
    if (!options.skipAuthRedirect) {
      localStorage.removeItem('ats_token');
      localStorage.removeItem('ats_user');
      // Only redirect if not already on an auth route
      if (!window.location.hash.includes('login')) {
        window.location.hash = '#/login';
      }
    }
    const err = await res.json().catch(() => ({ error: 'Authentication required' }));
    throw new Error(err.error || 'Authentication required');
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }

  return res.json();
}

export const api = {
  // ─── Auth ─────────────────────────────────────────────────
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  getProfile: () => request('/auth/me'),

  // ─── Companies ────────────────────────────────────────────
  getCompany: (id) => request(`/companies/${id}`),
  getCompanyJobs: (companyId) => request(`/companies/${companyId}/jobs`, { skipAuthRedirect: true }),
  createCompany: (data) => request('/companies', { method: 'POST', body: data }),

  // ─── Jobs ─────────────────────────────────────────────────
  createJob: (data) => request('/jobs', { method: 'POST', body: data }),
  getJob: (id) => request(`/jobs/${id}`),
  getJobPipeline: (id) => request(`/jobs/${id}/pipeline`, { skipAuthRedirect: true }),
  updateJob: (id, data) => request(`/jobs/${id}`, { method: 'PATCH', body: data }),
  getJobAuditLog: (id) => request(`/jobs/${id}/audit-log`, { skipAuthRedirect: true }),

  // ─── Applications ────────────────────────────────────────
  getMyApplications: () => request('/applications/my', { skipAuthRedirect: true }),
  applyToJob: (jobId, data) => request(`/jobs/${jobId}/apply`, { method: 'POST', body: data }),
  getApplicationStatus: (id) => request(`/applications/${id}/status`, { skipAuthRedirect: true }),
  acknowledgePromotion: (id) => request(`/applications/${id}/acknowledge`, { method: 'POST' }),
  withdrawApplication: (id) => request(`/applications/${id}/withdraw`, { method: 'POST' }),
  rejectApplication: (id) => request(`/applications/${id}/reject`, { method: 'POST' }),
  hireApplication: (id) => request(`/applications/${id}/hire`, { method: 'POST' }),
  getApplicationAuditLog: (id) => request(`/applications/${id}/audit-log`, { skipAuthRedirect: true }),
  lookupByEmail: (jobId, email) => request(`/applications/lookup?job_id=${jobId}&email=${encodeURIComponent(email)}`),
};
