import { useEffect, useState } from 'react';
import { Modal } from './Modal.jsx';

const INITIAL_FORM = {
  name: '',
  email: '',
  phone: '',
  company: '',
};

export function CustomerModal({ isOpen, customer, onClose, onSave }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isEditing = Boolean(customer?.id);

  useEffect(() => {
    if (isOpen) {
      setForm({
        name: customer?.name || '',
        email: customer?.email || '',
        phone: customer?.phone || '',
        company: customer?.company || '',
      });
      setError('');
      setSubmitting(false);
    }
  }, [isOpen, customer]);

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.name.trim()) {
      setError('Customer name is required.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onSave(
        {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          company: form.company.trim(),
        },
        customer?.id
      );
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to save customer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit Customer' : 'Add New Customer'}
      subtitle={
        isEditing
          ? 'Update customer contact details in Supabase.'
          : 'Create a new customer profile to track follow-ups.'
      }
    >
      <form onSubmit={handleSubmit} className="form-stack">
        {error && <div className="alert alert-error">{error}</div>}

        <div className="form-field">
          <label htmlFor="customer-name">
            Full Name <span className="required">*</span>
          </label>
          <input
            id="customer-name"
            type="text"
            placeholder="e.g. Sarah Jenkins"
            value={form.name}
            onChange={handleChange('name')}
            required
            autoFocus
          />
        </div>

        <div className="form-grid-2">
          <div className="form-field">
            <label htmlFor="customer-email">Email</label>
            <input
              id="customer-email"
              type="email"
              placeholder="sarah@acme.com"
              value={form.email}
              onChange={handleChange('email')}
            />
          </div>

          <div className="form-field">
            <label htmlFor="customer-phone">Phone</label>
            <input
              id="customer-phone"
              type="tel"
              placeholder="+1 (555) 234-5678"
              value={form.phone}
              onChange={handleChange('phone')}
            />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="customer-company">Company</label>
          <input
            id="customer-company"
            type="text"
            placeholder="e.g. Acme Creative Studio"
            value={form.company}
            onChange={handleChange('company')}
          />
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
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? 'Saving...'
              : isEditing
                ? 'Save Changes'
                : 'Add Customer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
