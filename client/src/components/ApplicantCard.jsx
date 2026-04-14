import StatusBadge from './StatusBadge';
import CountdownTimer from './CountdownTimer';
import { CalendarIcon, AlertTriangleIcon, BarChartIcon, CheckIcon, XIcon } from './Icons';
import './ApplicantCard.css';

export default function ApplicantCard({ applicant, onHire, onReject, showActions = true }) {
  const isPending = applicant.status === 'pending_response';
  const isActive = applicant.status === 'active';

  return (
    <div className={`applicant-card glass-card ${isPending ? 'card-pending' : ''}`} id={`applicant-${applicant.id}`}>
      <div className="applicant-header">
        <div className="applicant-info">
          <div className="applicant-avatar">
            {applicant.applicant_name.charAt(0).toUpperCase()}
          </div>
          <div>
            <h4 className="applicant-name">{applicant.applicant_name}</h4>
            <span className="applicant-email">{applicant.applicant_email}</span>
          </div>
        </div>
        <StatusBadge status={applicant.status} />
      </div>

      <div className="applicant-meta">
        <span className="meta-item">
          <CalendarIcon size={14} style={{ marginRight: '4px', display: 'inline' }} /> Applied {formatDate(applicant.applied_at)}
        </span>
        {applicant.decay_count > 0 && (
          <span className="meta-item meta-decay">
            <AlertTriangleIcon size={14} style={{ marginRight: '4px', display: 'inline' }} /> {applicant.decay_count} decay{applicant.decay_count > 1 ? 's' : ''}
          </span>
        )}
        {applicant.queue_rank && (
          <span className="meta-item meta-rank">
            <BarChartIcon size={14} style={{ marginRight: '4px', display: 'inline' }} /> #{applicant.queue_rank} in queue
          </span>
        )}
      </div>

      {isPending && applicant.acknowledge_deadline && (
        <div className="applicant-deadline">
          <span className="deadline-label">Deadline to respond:</span>
          <CountdownTimer deadline={applicant.acknowledge_deadline} />
        </div>
      )}

      {showActions && (isActive || isPending) && (
        <div className="applicant-actions">
          <button className="btn btn-success btn-sm" onClick={() => onHire?.(applicant.id)} id={`hire-${applicant.id}`}>
            <CheckIcon size={14} /> Hire
          </button>
          <button className="btn btn-danger btn-sm" onClick={() => onReject?.(applicant.id)} id={`reject-${applicant.id}`}>
            <XIcon size={14} /> Reject
          </button>
        </div>
      )}
    </div>
  );
}

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric',
  });
}
