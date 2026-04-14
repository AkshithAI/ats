import StatusBadge from './StatusBadge';
import { InboxIcon, AlertTriangleIcon, CheckIcon, ArchiveIcon, SparklesIcon, XIcon, BriefcaseIcon } from './Icons';
import './AuditTimeline.css';

const EVENT_ICONS = {
  application_received: <InboxIcon size={14} />,
  status_change: <ArchiveIcon size={14} />,
  promoted: <SparklesIcon size={14} />,
  acknowledged: <CheckIcon size={14} />,
  decayed: <AlertTriangleIcon size={14} />,
  auto_withdrawn: <XIcon size={14} />,
  hired: <SparklesIcon size={14} />,
  rejected: <XIcon size={14} />,
  withdrawn: <ArchiveIcon size={14} />,
};

export default function AuditTimeline({ events }) {
  if (!events || events.length === 0) {
    return (
      <div className="empty-state">
        <div className="empty-state-icon"><ArchiveIcon size={32} /></div>
        <p>No events yet</p>
      </div>
    );
  }

  return (
    <div className="audit-timeline" id="audit-timeline">
      {events.map((event, idx) => (
        <div key={event.id} className="timeline-item animate-in" style={{ animationDelay: `${idx * 50}ms` }}>
          <div className="timeline-connector">
            <div className="timeline-dot">{EVENT_ICONS[event.event_type] || <BriefcaseIcon size={14} />}</div>
            {idx < events.length - 1 && <div className="timeline-line" />}
          </div>
          <div className="timeline-content glass-card">
            <div className="timeline-header">
              <span className="timeline-event-type">{formatEventType(event.event_type)}</span>
              <span className="timeline-time">{formatTime(event.created_at)}</span>
            </div>
            {event.applicant_name && (
              <div className="timeline-applicant">{event.applicant_name}</div>
            )}
            <div className="timeline-details">
              {event.old_status && (
                <div className="timeline-transition">
                  <StatusBadge status={event.old_status} size="sm" />
                  <span className="timeline-arrow">→</span>
                  <StatusBadge status={event.new_status} size="sm" />
                </div>
              )}
              {event.old_position != null && (
                <span className="timeline-meta">Position: #{event.old_position} → #{event.new_position ?? '—'}</span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function formatEventType(type) {
  return type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatTime(dateStr) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / 60000);
  const diffHr = Math.floor(diffMs / 3600000);

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
