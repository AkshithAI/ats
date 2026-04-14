import { useState } from 'react';
import { api } from '../services/api';

export default function CreateJobModal({ companyId, onClose, onCreated }) {
  const [form, setForm] = useState({
    title: '',
    description: '',
    active_capacity: 5,
    decay_window_hours: 72,
    max_decay_count: 3,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const job = await api.createJob({ ...form, company_id: companyId });
      onCreated?.(job);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const updateField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  /**
   * Safe parseInt for number inputs — returns the default value
   * instead of NaN when the input is empty or invalid.
   */
  const updateNumberField = (field, value, defaultVal = 1) => {
    const parsed = parseInt(value, 10);
    setForm((prev) => ({ ...prev, [field]: isNaN(parsed) ? defaultVal : parsed }));
  };

  return (
    <div className="modal-overlay" onClick={onClose} id="create-job-modal">
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Create Job Opening</h2>
          <button className="modal-close" onClick={onClose} id="close-modal-btn">&times;</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label" htmlFor="job-title">Job Title *</label>
              <input
                id="job-title"
                className="form-input"
                type="text"
                value={form.title}
                onChange={(e) => updateField('title', e.target.value)}
                placeholder="e.g. Senior Backend Engineer"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="job-description">Description</label>
              <textarea
                id="job-description"
                className="form-textarea"
                value={form.description}
                onChange={(e) => updateField('description', e.target.value)}
                placeholder="Job description..."
                rows={3}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 'var(--space-md)' }}>
              <div className="form-group">
                <label className="form-label" htmlFor="active-capacity">Active Capacity *</label>
                <input
                  id="active-capacity"
                  className="form-input"
                  type="number"
                  min="1"
                  value={form.active_capacity}
                  onChange={(e) => updateNumberField('active_capacity', e.target.value, 5)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="decay-window">Decay Window (hrs)</label>
                <input
                  id="decay-window"
                  className="form-input"
                  type="number"
                  min="1"
                  value={form.decay_window_hours}
                  onChange={(e) => updateNumberField('decay_window_hours', e.target.value, 72)}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="max-decays">Max Decays</label>
                <input
                  id="max-decays"
                  className="form-input"
                  type="number"
                  min="1"
                  value={form.max_decay_count}
                  onChange={(e) => updateNumberField('max_decay_count', e.target.value, 3)}
                />
              </div>
            </div>

            {error && <div className="error-message" style={{ color: 'var(--color-rejected)', fontSize: 'var(--font-sm)' }}>❌ {error}</div>}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading || !form.title} id="submit-job-btn">
              {loading ? 'Creating...' : 'Create Job'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
