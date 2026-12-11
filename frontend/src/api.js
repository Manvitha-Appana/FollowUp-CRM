const API_BASE = '/api';

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data?.error || `Request failed (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }

  return data;
}

export const api = {
  getHealth: () => request('/health'),
  getDashboard: () => request('/dashboard'),

  // Customers
  listCustomers: (search = '') => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    const qs = params.toString();
    return request(`/customers${qs ? `?${qs}` : ''}`);
  },
  createCustomer: (payload) =>
    request('/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCustomer: (id, payload) =>
    request(`/customers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteCustomer: (id) =>
    request(`/customers/${id}`, {
      method: 'DELETE',
    }),

  // Follow-ups
  listFollowups: ({ customer_id = '', status = '', overdue_only = false } = {}) => {
    const params = new URLSearchParams();
    if (customer_id) params.set('customer_id', customer_id);
    if (status && status !== 'All') params.set('status', status);
    if (overdue_only) params.set('overdue_only', 'true');
    const qs = params.toString();
    return request(`/followups${qs ? `?${qs}` : ''}`);
  },
  createFollowup: (payload) =>
    request('/followups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateFollowup: (id, payload) =>
    request(`/followups/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteFollowup: (id) =>
    request(`/followups/${id}`, {
      method: 'DELETE',
    }),
};
