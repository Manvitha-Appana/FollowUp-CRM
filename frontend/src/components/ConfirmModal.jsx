import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal.jsx';

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = 'Delete',
  onClose,
  onConfirm,
}) {
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <div className="confirm-body">
        <div className="confirm-icon">
          <AlertTriangle size={22} />
        </div>
        <p className="confirm-message">{message}</p>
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
          type="button"
          className="btn btn-danger"
          onClick={handleConfirm}
          disabled={submitting}
        >
          {submitting ? 'Deleting...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
