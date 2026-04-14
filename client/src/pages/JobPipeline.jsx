import { useState, useCallback } from 'react';
import { usePolling } from '../hooks/usePolling';
import { api } from '../services/api';
import PipelineBoard from '../components/PipelineBoard';
import AuditTimeline from '../components/AuditTimeline';
import StatusBadge from '../components/StatusBadge';
import { AlertTriangleIcon, InboxIcon } from '../components/Icons';
import './JobPipeline.css';

export default function JobPipeline({ jobId, onNavigate }) {
  const [activeTab, setActiveTab] = useState('pipeline');
  const [toast, setToast] = useState(null);
  const [applyForm, setApplyForm] = useState({ name: '', email: '' });
  const [applying, setApplying] = useState(false);

  const fetchPipeline = useCallback(() => api.getJobPipeline(jobId), [jobId]);
  const fetchAuditLog = useCallback(() => api.getJobAuditLog(jobId), [jobId]);

  const { data: pipeline, loading, error, refetch } = usePolling(fetchPipeline, 10000);
  const { data: auditLog, refetch: refetchAudit } = usePolling(fetchAuditLog, 10000);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleAction = async (action, id) => {
    try {
      if (action === 'hire') {
        await api.hireApplication(id);
        showToast('Applicant hired successfully!');
      } else if (action === 'reject') {
        await api.rejectApplication(id);
        showToast('Applicant rejected');
      }
      refetch();
      refetchAudit();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleApply = async (e) => {
    e.preventDefault();
    if (!applyForm.name.trim() || !applyForm.email.trim()) return;
    setApplying(true);
    try {
      await api.applyToJob(jobId, {
        applicant_name: applyForm.name,
        applicant_email: applyForm.email,
      });
      showToast('Application submitted successfully!');
      setApplyForm({ name: '', email: '' });
      refetch();
      refetchAudit();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setApplying(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-container">
        <div className="spinner" />
        <p>Loading pipeline...</p>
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

  const job = pipeline?.job;

  return (
    <div className="job-pipeline animate-in" id="job-pipeline-page">
      {/* Header */}
      <div className="page-header">
        <button className="btn btn-ghost btn-sm" onClick={() => onNavigate('dashboard')} id="back-to-dashboard">
          ← Back to Dashboard
        </button>
        <div className="pipeline-header-row">
          <div>
            <h1>{job?.title}</h1>
            <p>{job?.description}</p>
          </div>
          <div className="pipeline-header-meta">
            <StatusBadge status={job?.status} />
            <span className="header-capacity">
              Capacity: {pipeline?.stats?.active_count ?? 0}/{job?.active_capacity ?? 0}
            </span>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-value" style={{ color: 'var(--color-active)' }}>
            {pipeline?.stats?.active_count ?? 0}
          </div>
          <div className="stat-label">Active</div>
        </div>
        <div className="stat-card">
          <div className="stat-value" style={{ color: 'var(--color-waitlisted)' }}>
            {pipeline?.stats?.waitlisted_count ?? 0}
          </div>
          <div className="stat-label">Waitlisted</div>
        </div>
        <div className="stat-card">
          <div className="stat-value" style={{ color: 'var(--text-secondary)' }}>
            {pipeline?.stats?.terminal_count ?? 0}
          </div>
          <div className="stat-label">Resolved</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{pipeline?.stats?.total ?? 0}</div>
          <div className="stat-label">Total</div>
        </div>
      </div>

      {/* Quick Apply Form */}
      <div className="quick-apply glass-card-static">
        <h3 className="quick-apply-title"><InboxIcon size={20} style={{ verticalAlign: 'text-bottom', marginRight: '8px' }} /> Quick Apply</h3>
        <form className="quick-apply-form" onSubmit={handleApply}>
          <input
            className="form-input"
            type="text"
            placeholder="Applicant Name"
            value={applyForm.name}
            onChange={(e) => setApplyForm((p) => ({ ...p, name: e.target.value }))}
            required
            id="apply-name-input"
          />
          <input
            className="form-input"
            type="email"
            placeholder="Email Address"
            value={applyForm.email}
            onChange={(e) => setApplyForm((p) => ({ ...p, email: e.target.value }))}
            required
            id="apply-email-input"
          />
          <button className="btn btn-primary" type="submit" disabled={applying} id="submit-apply-btn">
            {applying ? 'Submitting...' : 'Submit Application'}
          </button>
        </form>
      </div>

      {/* Tabs */}
      <div className="pipeline-tabs">
        <button
          className={`tab-btn ${activeTab === 'pipeline' ? 'active' : ''}`}
          onClick={() => setActiveTab('pipeline')}
          id="tab-pipeline"
        >
          Pipeline Board
        </button>
        <button
          className={`tab-btn ${activeTab === 'audit' ? 'active' : ''}`}
          onClick={() => setActiveTab('audit')}
          id="tab-audit"
        >
          Audit Trail
        </button>
      </div>

      {/* Content */}
      {activeTab === 'pipeline' && pipeline && (
        <PipelineBoard
          active={pipeline.active}
          waitlisted={pipeline.waitlisted}
          terminal={pipeline.terminal}
          onHire={(id) => handleAction('hire', id)}
          onReject={(id) => handleAction('reject', id)}
        />
      )}

      {activeTab === 'audit' && auditLog && (
        <div className="audit-section">
          <AuditTimeline events={auditLog} />
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className={`toast toast-${toast.type}`} id="toast-notification">
          {toast.message}
        </div>
      )}
    </div>
  );
}
