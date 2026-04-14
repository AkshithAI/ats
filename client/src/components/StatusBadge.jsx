import './StatusBadge.css';

const STATUS_CONFIG = {
  active: { label: 'Active', className: 'badge-active' },
  pending_response: { label: 'Pending Response', className: 'badge-pending' },
  waitlisted: { label: 'Waitlisted', className: 'badge-waitlisted' },
  hired: { label: 'Hired', className: 'badge-hired' },
  rejected: { label: 'Rejected', className: 'badge-rejected' },
  withdrawn: { label: 'Withdrawn', className: 'badge-withdrawn' },
  applied: { label: 'Applied', className: 'badge-waitlisted' },
  open: { label: 'Open', className: 'badge-active' },
  closed: { label: 'Closed', className: 'badge-rejected' },
  paused: { label: 'Paused', className: 'badge-pending' },
};

export default function StatusBadge({ status, size = 'md' }) {
  const config = STATUS_CONFIG[status] || { label: status, className: 'badge-default' };

  return (
    <span className={`status-badge ${config.className} badge-${size}`} id={`badge-${status}`}>
      <span className="badge-dot" />
      {config.label}
    </span>
  );
}
