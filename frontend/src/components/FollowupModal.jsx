import { useEffect, useState } from 'react';
import { Modal } from './Modal.jsx';

function getTodayInputDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function FollowupModal({
  isOpen,
  followup,
  customers,
  defaultCustomerId = '',
  onClose,
  onSave,
}) {
  const [form, setForm] = useState({
    customer_id: '',
    title: '',
    description: '',
    due_date: getTodayInputDate(),
    status: 'Pending',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isEditing = Boolean(followup?.id);

  useEffect(() => {
    if (isOpen) {
      setForm({
        customer_id:
          followup?.customer_id ||
          defaultCustomerId ||
          (customers.length > 0 ? customers[0].id : ''),
        title: followup?.title || '',
        description: followup?.description || '',
        due_date: followup?.due_date || getTodayInputDate(),
        status: followup?.status || 'Pending',
      });
      setError('');
      setSubmitting(false);
    }
  }, [isOpen, followup, customers, defaultCustomerId]);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.customer_id) {
      setError('Please select a customer.');
      return;
    }
    if (!form.title.trim()) {
      setError('Follow-up title is required.');
      return;
    }
    if (!form.due_date) {
      setError('Due date is required.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onSave(
        {
          customer_id: form.customer_id,
          title: form.title.trim(),
          description: form.description.trim(),
          due_date: form.due_date,
          status: form.status,
        },
        followup?.id
      );
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save follow-up.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit Follow-Up' : 'Schedule Follow-Up'}
      subtitle={
        isEditing
          ? 'Update follow-up details, due date, or completion status.'
          : 'Assign a follow-up task and due date to a customer.'
      }
    >
      <form onSubmit={handleSubmit} className="form-stack">
        {error && <div className="alert alert-error">{error}</div>}

        <div className="form-field">
          <label htmlFor="followup-customer">
            Customer <span className="required">*</span>
          </label>
          <select
            id="followup-customer"
            value={form.customer_id}
            onChange={handleChange('customer_id')}
            required
          >
            <option value="" disabled>
              Select a customer...
            </option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.company ? ` (${c.company})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="followup-title">
            Title <span className="required">*</span>
          </label>
          <input
            id="followup-title"
            type="text"
            placeholder="e.g. Send Q4 proposal & pricing deck"
            value={form.title}
            onChange={handleChange('title')}
            required
            autoFocus
          />
        </div>

        <div className="form-field">
          <label htmlFor="followup-description">Description</label>
          <textarea
            id="followup-description"
            rows={3}
            placeholder="Add context, call notes, or next steps..."
            value={form.description}
            onChange={handleChange('description')}
          />
        </div>

        <div className="form-grid-2">
          <div className="form-field">
            <label htmlFor="followup-due-date">
              Due Date <span className="required">*</span>
            </label>
            <input
              id="followup-due-date"
              type="date"
              value={form.due_date}
              onChange={handleChange('due_date')}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="followup-status">Status</label>
            <select
              id="followup-status"
              value={form.status}
              onChange={handleChange('status')}
            >
              <option value="Pending">Pending</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || customers.length === 0}
          >
            {submitting
              ? 'Saving...'
              : isEditing
                ? 'Save Changes'
                : 'Create Follow-Up'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
