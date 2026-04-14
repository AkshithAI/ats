import { useState, useCallback, useEffect } from 'react';
import { usePolling } from '../hooks/usePolling';
import { api } from '../services/api';
import StatusBadge from '../components/StatusBadge';
import CountdownTimer from '../components/CountdownTimer';
import AuditTimeline from '../components/AuditTimeline';
import { AlertTriangleIcon, InboxIcon, SparklesIcon, CheckIcon, XIcon, BriefcaseIcon } from '../components/Icons';
import './ApplicantStatus.css';

/**
 * My Applications — auto-loads all applications for the logged-in user.
 * Replaces the old manual UUID lookup with a card-based dashboard.
 *
 * Each application card shows: job title, company, status, applied date.
 * Expanding a card reveals: queue position, countdown, audit timeline, and actions.
 */
export default function ApplicantStatus({ initialAppId }) {
  const [expandedId, setExpandedId] = useState(initialAppId || null);
  const [auditData, setAuditData] = useState({});
  const [toast, setToast] = useState(null);
  const [actionLoading, setActionLoading] = useState(null);

  // Auto-load all applications for this user
  const fetchMyApps = useCallback(() => api.getMyApplications(), []);
  const { data: applications, loading, error, refetch } = usePolling(fetchMyApps, 15000);

  // If initialAppId was passed (deep link), auto-expand it
  useEffect(() => {
    if (initialAppId && applications && applications.length > 0) {
      const found = applications.find(a => a.id === initialAppId);
      if (found) {
        setExpandedId(initialAppId);
      }
    }
  }, [initialAppId, applications]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const toggleExpand = async (appId) => {
    if (expandedId === appId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(appId);

    // Fetch audit log for this application if not cached
    if (!auditData[appId]) {
      try {
        const logs = await api.getApplicationAuditLog(appId);
        setAuditData(prev => ({ ...prev, [appId]: logs }));
      } catch (err) {
        console.error('Failed to load audit log:', err);
      }
    }
  };

  const handleAcknowledge = async (appId) => {
    setActionLoading(appId);
    try {
      await api.acknowledgePromotion(appId);
      showToast('Promotion acknowledged! You are now active.');
      refetch();
      // Refresh audit for this app
      const logs = await api.getApplicationAuditLog(appId);
      setAuditData(prev => ({ ...prev, [appId]: logs }));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const handleWithdraw = async (appId) => {
    if (!window.confirm('Are you sure you want to withdraw this application? This cannot be undone.')) return;
    setActionLoading(appId);
    try {
      await api.withdrawApplication(appId);
      showToast('Application withdrawn');
      refetch();
      const logs = await api.getApplicationAuditLog(appId);
      setAuditData(prev => ({ ...prev, [appId]: logs }));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setActionLoading(null);
    }
  };

  // Group applications by status
  const activeApps = applications?.filter(a => ['active', 'pending_response'].includes(a.status)) || [];
  const waitlistedApps = applications?.filter(a => a.status === 'waitlisted') || [];
  const resolvedApps = applications?.filter(a => ['hired', 'rejected', 'withdrawn'].includes(a.status)) || [];

  const statusPriority = { pending_response: 0, active: 1, waitlisted: 2, hired: 3, rejected: 4, withdrawn: 5 };
  const sortedApps = [...(applications || [])].sort((a, b) => {
    const aPri = statusPriority[a.status] ?? 99;
    const bPri = statusPriority[b.status] ?? 99;
    if (aPri !== bPri) return aPri - bPri;
    return new Date(b.applied_at) - new Date(a.applied_at);
  });

  if (loading) {
    return (
      <div className="loading-container">
        <div className="spinner" />
        <p>Loading your applications...</p>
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
    <div className="my-applications-page animate-in" id="my-applications-page">
      <div className="page-header" style={{ textAlign: 'center' }}>
        <h1>My Applications</h1>
        <p>Track all your job applications in one place</p>
      </div>

      {/* Summary Stats */}
      {applications && applications.length > 0 && (
        <div className="my-apps-stats">
          <div className="my-stat">
            <span className="my-stat-value" style={{ color: 'var(--color-active)' }}>{activeApps.length}</span>
            <span className="my-stat-label">Active</span>
          </div>
          <div className="my-stat-divider" />
          <div className="my-stat">
            <span className="my-stat-value" style={{ color: 'var(--color-waitlisted)' }}>{waitlistedApps.length}</span>
            <span className="my-stat-label">Waitlisted</span>
          </div>
          <div className="my-stat-divider" />
          <div className="my-stat">
            <span className="my-stat-value" style={{ color: 'var(--text-muted)' }}>{resolvedApps.length}</span>
            <span className="my-stat-label">Resolved</span>
          </div>
          <div className="my-stat-divider" />
          <div className="my-stat">
            <span className="my-stat-value">{applications.length}</span>
            <span className="my-stat-label">Total</span>
          </div>
        </div>
      )}

      {/* Empty State */}
      {(!applications || applications.length === 0) && (
        <div className="my-apps-empty glass-card-static">
          <div className="empty-state-icon"><InboxIcon size={48} /></div>
          <h3>No Applications Yet</h3>
          <p>You haven't applied to any positions yet. Once an admin adds you to a job pipeline, your applications will appear here automatically.</p>
        </div>
      )}

      {/* Application Cards */}
      {sortedApps.length > 0 && (
        <div className="my-apps-list">
          {sortedApps.map((app) => {
            const isExpanded = expandedId === app.id;
            const isTerminal = ['hired', 'rejected', 'withdrawn'].includes(app.status);
            const isPending = app.status === 'pending_response';
            const isLoading = actionLoading === app.id;

            return (
              <div
                key={app.id}
                className={`my-app-card glass-card ${isExpanded ? 'expanded' : ''} ${isPending ? 'card-pending' : ''} ${isTerminal ? 'card-terminal' : ''}`}
                id={`app-card-${app.id}`}
              >
                {/* Card Header — always visible, clickable */}
                <div className="my-app-card-header" onClick={() => toggleExpand(app.id)}>
                  <div className="my-app-card-left">
                    <h3 className="my-app-job-title">{app.job_title}</h3>
                    <span className="my-app-company">{app.company_name}</span>
                  </div>
                  <div className="my-app-card-right">
                    <StatusBadge status={app.status} />
                    {app.status === 'waitlisted' && app.queue_rank && (
                      <span className="my-app-rank">#{app.queue_rank}</span>
                    )}
                    <span className={`my-app-chevron ${isExpanded ? 'rotated' : ''}`}>▾</span>
                  </div>
                </div>

                {/* Pending Response Banner — always visible for urgency */}
                {isPending && !isExpanded && (
                  <div className="my-app-pending-hint">
                    <span><SparklesIcon size={16} style={{ display: 'inline', marginRight: '4px' }} /> You've been promoted! Click to acknowledge your spot</span>
                    {app.acknowledge_deadline && (
                      <CountdownTimer deadline={app.acknowledge_deadline} />
                    )}
                  </div>
                )}

                {/* Expanded Details */}
                {isExpanded && (
                  <div className="my-app-card-body animate-in">
                    {/* Application Meta */}
                    <div className="my-app-meta">
                      <div className="my-app-meta-item">
                        <span className="meta-label">Applied</span>
                        <span className="meta-value">
                          {new Date(app.applied_at).toLocaleDateString('en-US', {
                            month: 'long', day: 'numeric', year: 'numeric'
                          })}
                        </span>
                      </div>
                      <div className="my-app-meta-item">
                        <span className="meta-label">Capacity</span>
                        <span className="meta-value">{app.active_capacity} slots</span>
                      </div>
                      <div className="my-app-meta-item">
                        <span className="meta-label">Decay Window</span>
                        <span className="meta-value">{app.decay_window_hours}h</span>
                      </div>
                      <div className="my-app-meta-item">
                        <span className="meta-label">App ID</span>
                        <code className="meta-code">{app.id.slice(0, 8)}…</code>
                      </div>
                    </div>

                    {/* Waitlisted — Queue Position */}
                    {app.status === 'waitlisted' && app.queue_rank && (
                      <div className="my-app-waitlist-info">
                        <div className="queue-position-display">
                          <span className="queue-hash">#</span>
                          <span className="queue-number">{app.queue_rank}</span>
                        </div>
                        <span className="queue-label">in the waitlist queue</span>
                        {app.decay_count > 0 && (
                          <span className="queue-decay-note">
                            <AlertTriangleIcon size={14} style={{ display: 'inline', marginRight: '4px' }} /> {app.decay_count} previous decay{app.decay_count > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Pending Response — Countdown + Acknowledge */}
                    {isPending && (
                      <div className="my-app-pending-section">
                        <div className="pending-banner">
                          <h3><SparklesIcon size={24} style={{ display: 'inline', marginRight: '8px' }} /> You've been promoted!</h3>
                          <p>Please acknowledge your spot before the deadline:</p>
                          <div className="pending-countdown">
                            <CountdownTimer deadline={app.acknowledge_deadline} />
                          </div>
                          <button
                            className="btn btn-success btn-lg"
                            onClick={(e) => { e.stopPropagation(); handleAcknowledge(app.id); }}
                            disabled={isLoading}
                            id={`acknowledge-btn-${app.id}`}
                          >
                            {isLoading ? 'Acknowledging...' : <><CheckIcon size={16} /> Acknowledge My Spot</>}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Actions */}
                    {!isTerminal && (
                      <div className="my-app-actions">
                        <button
                          className="btn btn-ghost btn-sm"
                          onClick={(e) => { e.stopPropagation(); handleWithdraw(app.id); }}
                          disabled={isLoading}
                          id={`withdraw-btn-${app.id}`}
                        >
                          {isLoading ? 'Processing...' : <><XIcon size={16} /> Withdraw Application</>}
                        </button>
                      </div>
                    )}

                    {/* Terminal Status Info */}
                    {isTerminal && (
                      <div className={`my-app-terminal-info terminal-${app.status}`}>
                        {app.status === 'hired' && <span><SparklesIcon size={16} style={{ display: 'inline', marginRight: '4px' }} /> Congratulations! You've been hired.</span>}
                        {app.status === 'rejected' && <span>This application was not selected to move forward.</span>}
                        {app.status === 'withdrawn' && <span>This application has been withdrawn.</span>}
                      </div>
                    )}

                    {/* Audit Timeline */}
                    {auditData[app.id] && auditData[app.id].length > 0 && (
                      <div className="my-app-timeline">
                        <h4 className="timeline-section-title"><BriefcaseIcon size={16} style={{ display: 'inline', marginRight: '4px' }} /> Timeline</h4>
                        <AuditTimeline events={auditData[app.id]} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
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
