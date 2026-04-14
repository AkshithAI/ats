import ApplicantCard from './ApplicantCard';
import { ArchiveIcon, SparklesIcon } from './Icons';
import './PipelineBoard.css';

export default function PipelineBoard({ active, waitlisted, terminal, onHire, onReject }) {
  return (
    <div className="pipeline-board" id="pipeline-board">
      {/* Active Column */}
      <div className="pipeline-column">
        <div className="column-header">
          <h3 className="column-title">
            <span className="column-dot dot-active" />
            Active
          </h3>
          <span className="column-count">{active.length}</span>
        </div>
        <div className="column-body">
          {active.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon"><ArchiveIcon size={32} /></div>
              <p>No active applicants</p>
            </div>
          ) : (
            active.map((app) => (
              <ApplicantCard
                key={app.id}
                applicant={app}
                onHire={onHire}
                onReject={onReject}
              />
            ))
          )}
        </div>
      </div>

      {/* Waitlisted Column */}
      <div className="pipeline-column">
        <div className="column-header">
          <h3 className="column-title">
            <span className="column-dot dot-waitlisted" />
            Waitlisted
          </h3>
          <span className="column-count">{waitlisted.length}</span>
        </div>
        <div className="column-body">
          {waitlisted.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon"><SparklesIcon size={32} /></div>
              <p>No one waitlisted</p>
            </div>
          ) : (
            waitlisted.map((app) => (
              <div key={app.id} className="waitlist-item glass-card animate-in" id={`waitlist-${app.id}`}>
                <div className="waitlist-rank">#{app.queue_rank}</div>
                <div className="waitlist-info">
                  <span className="waitlist-name">{app.applicant_name}</span>
                  <span className="waitlist-email">{app.applicant_email}</span>
                </div>
                {app.decay_count > 0 && (
                  <span className="waitlist-decay">⚠ {app.decay_count}x decayed</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Terminal Column */}
      {terminal && terminal.length > 0 && (
        <div className="pipeline-column column-terminal">
          <div className="column-header">
            <h3 className="column-title">
              <span className="column-dot dot-terminal" />
              Resolved
            </h3>
            <span className="column-count">{terminal.length}</span>
          </div>
          <div className="column-body">
            {terminal.map((app) => (
              <div key={app.id} className="terminal-item glass-card" id={`terminal-${app.id}`}>
                <div className="terminal-info">
                  <span className="terminal-name">{app.applicant_name}</span>
                  <span className={`terminal-status status-${app.status}`}>
                    {app.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
