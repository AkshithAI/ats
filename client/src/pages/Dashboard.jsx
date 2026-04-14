import { useState, useCallback } from 'react';
import { usePolling } from '../hooks/usePolling';
import { api } from '../services/api';
import StatusBadge from '../components/StatusBadge';
import CreateJobModal from '../components/CreateJobModal';
import { AlertTriangleIcon, BriefcaseIcon } from '../components/Icons';
import './Dashboard.css';

export default function Dashboard({ companyId, onNavigate }) {
  const [showCreateModal, setShowCreateModal] = useState(false);

  const fetchJobs = useCallback(() => api.getCompanyJobs(companyId), [companyId]);
  const { data: jobs, loading, error, refetch } = usePolling(fetchJobs, 10000);

  if (loading) {
    return (
      <div className="loading-container">
        <div className="spinner" />
        <p>Loading dashboard...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="error-container">
        <span className="error-icon"><AlertTriangleIcon size={32} /></span>
        <p className="error-message">{error}</p>
        <button className="btn btn-ghost" onClick={refetch}>Retry</button>
      </div>
    );
  }

  return (
    <div className="dashboard animate-in" id="dashboard-page">
      <div className="page-header">
        <div className="dashboard-header-row">
          <div>
            <h1>Hiring Pipeline</h1>
            <p>Manage your open positions and applicants</p>
          </div>
          <button
            className="btn btn-primary btn-lg"
            onClick={() => setShowCreateModal(true)}
            id="create-job-btn"
          >
            + New Job
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      {jobs && jobs.length > 0 && (
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--accent-primary)' }}>
              {jobs.length}
            </div>
            <div className="stat-label">Open Positions</div>
          </div>
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--color-active)' }}>
              {jobs.reduce((sum, j) => sum + parseInt(j.active_count || 0, 10), 0)}
            </div>
            <div className="stat-label">Active Candidates</div>
          </div>
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--color-waitlisted)' }}>
              {jobs.reduce((sum, j) => sum + parseInt(j.waitlisted_count || 0, 10), 0)}
            </div>
            <div className="stat-label">Waitlisted</div>
          </div>
          <div className="stat-card">
            <div className="stat-value" style={{ color: 'var(--text-secondary)' }}>
              {jobs.reduce((sum, j) => sum + parseInt(j.total_applications || 0, 10), 0)}
            </div>
            <div className="stat-label">Total Applications</div>
          </div>
        </div>
      )}

      {/* Job Cards */}
      {!jobs || jobs.length === 0 ? (
        <div className="empty-state glass-card-static">
          <div className="empty-state-icon"><BriefcaseIcon size={48} /></div>
          <p>No job openings yet. Create one to get started!</p>
        </div>
      ) : (
        <div className="jobs-grid">
          {jobs.map((job) => (
            <div
              key={job.id}
              className="job-card glass-card"
              onClick={() => onNavigate('pipeline', job.id)}
              id={`job-card-${job.id}`}
            >
              <div className="job-card-header">
                <h3 className="job-card-title">{job.title}</h3>
                <StatusBadge status={job.status} />
              </div>

              {job.description && (
                <p className="job-card-desc">{job.description.slice(0, 120)}{job.description.length > 120 ? '...' : ''}</p>
              )}

              <div className="job-card-stats">
                <div className="job-stat">
                  <span className="job-stat-value stat-active">{job.active_count}</span>
                  <span className="job-stat-label">Active</span>
                </div>
                <div className="job-stat-divider" />
                <div className="job-stat">
                  <span className="job-stat-value stat-waitlisted">{job.waitlisted_count}</span>
                  <span className="job-stat-label">Waitlisted</span>
                </div>
                <div className="job-stat-divider" />
                <div className="job-stat">
                  <span className="job-stat-value">{job.total_applications}</span>
                  <span className="job-stat-label">Total</span>
                </div>
                <div className="job-stat-divider" />
                <div className="job-stat">
                  <span className="job-stat-value stat-capacity">{job.active_capacity}</span>
                  <span className="job-stat-label">Capacity</span>
                </div>
              </div>

              <div className="job-card-footer">
                <span className="job-card-meta">
                  Decay: {job.decay_window_hours}h window · {job.max_decay_count} max
                </span>
                <span className="job-card-arrow">→</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreateModal && (
        <CreateJobModal
          companyId={companyId}
          onClose={() => setShowCreateModal(false)}
          onCreated={() => refetch()}
        />
      )}
    </div>
  );
}
