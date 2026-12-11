import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  LayoutDashboard,
  ListChecks,
  Mail,
  Menu,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from './api.js';
import { ConfirmModal } from './components/ConfirmModal.jsx';
import { CustomerModal } from './components/CustomerModal.jsx';
import { FollowupModal } from './components/FollowupModal.jsx';

function formatDate(dateString) {
  if (!dateString) return '—';
  const match = String(dateString).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  const parsed = new Date(dateString);
  return Number.isNaN(parsed.getTime())
    ? dateString
    : parsed.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
}

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [health, setHealth] = useState({ supabaseConfigured: true });
  const [dashboard, setDashboard] = useState({
    totalCustomers: 0,
    pendingFollowups: 0,
    completedFollowups: 0,
    overdueFollowups: 0,
    upcomingFollowups: [],
  });
  const [customers, setCustomers] = useState([]);
  const [followups, setFollowups] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState(null); // { type: 'success' | 'error', text: string }

  // Filters
  const [customerSearch, setCustomerSearch] = useState('');
  const [followupStatusFilter, setFollowupStatusFilter] = useState('All'); // All | Pending | Completed | Overdue
  const [followupCustomerFilter, setFollowupCustomerFilter] = useState('');
  const [followupSearch, setFollowupSearch] = useState('');

  // Modals
  const [customerModal, setCustomerModal] = useState({ open: false, customer: null });
  const [followupModal, setFollowupModal] = useState({
    open: false,
    followup: null,
    defaultCustomerId: '',
  });
  const [deleteTarget, setDeleteTarget] = useState(null); // { type: 'customer' | 'followup', item }

  const showBanner = useCallback((type, text) => {
    setBanner({ type, text });
  }, []);

  useEffect(() => {
    if (!banner) return undefined;
    const timer = setTimeout(() => setBanner(null), 5000);
    return () => clearTimeout(timer);
  }, [banner]);

  const loadAllData = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const healthRes = await api.getHealth();
        setHealth(healthRes);

        if (!healthRes.supabaseConfigured) {
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const [dashboardRes, customersRes, followupsRes] = await Promise.all([
          api.getDashboard(),
          api.listCustomers(),
          api.listFollowups(),
        ]);

        setDashboard(dashboardRes);
        setCustomers(customersRes.customers || []);
        setFollowups(followupsRes.followups || []);
      } catch (err) {
        showBanner('error', err.message || 'Failed to load CRM data.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showBanner]
  );

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Filtered lists
  const filteredCustomers = useMemo(() => {
    const query = customerSearch.trim().toLowerCase();
    if (!query) return customers;
    return customers.filter((c) =>
      [c.name, c.email, c.phone, c.company]
        .filter(Boolean)
        .some((val) => val.toLowerCase().includes(query))
    );
  }, [customers, customerSearch]);

  const filteredFollowups = useMemo(() => {
    return followups.filter((f) => {
      if (followupStatusFilter === 'Pending' && f.status !== 'Pending') return false;
      if (followupStatusFilter === 'Completed' && f.status !== 'Completed') return false;
      if (followupStatusFilter === 'Overdue' && !f.is_overdue) return false;
      if (followupCustomerFilter && f.customer_id !== followupCustomerFilter) return false;

      const query = followupSearch.trim().toLowerCase();
      if (query) {
        const matchesText = [f.title, f.description, f.customer_name, f.customer_company]
          .filter(Boolean)
          .some((val) => val.toLowerCase().includes(query));
        if (!matchesText) return false;
      }
      return true;
    });
  }, [followups, followupStatusFilter, followupCustomerFilter, followupSearch]);

  // CRUD handlers
  const handleSaveCustomer = async (payload, customerId) => {
    if (customerId) {
      const { customer } = await api.updateCustomer(customerId, payload);
      showBanner('success', `Updated customer "${customer.name}".`);
    } else {
      const { customer } = await api.createCustomer(payload);
      showBanner('success', `Added customer "${customer.name}".`);
    }
    await loadAllData({ silent: true });
  };

  const handleSaveFollowup = async (payload, followupId) => {
    if (followupId) {
      const { followup } = await api.updateFollowup(followupId, payload);
      showBanner('success', `Updated follow-up "${followup.title}".`);
    } else {
      const { followup } = await api.createFollowup(payload);
      showBanner('success', `Created follow-up "${followup.title}".`);
    }
    await loadAllData({ silent: true });
  };

  const handleToggleFollowupStatus = async (followup) => {
    const nextStatus = followup.status === 'Completed' ? 'Pending' : 'Completed';
    try {
      await api.updateFollowup(followup.id, { status: nextStatus });
      showBanner(
        'success',
        nextStatus === 'Completed'
          ? `Marked "${followup.title}" as Completed.`
          : `Reopened "${followup.title}" as Pending.`
      );
      await loadAllData({ silent: true });
    } catch (err) {
      showBanner('error', err.message || 'Failed to update follow-up status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.type === 'customer') {
        await api.deleteCustomer(deleteTarget.item.id);
        showBanner('success', `Deleted customer "${deleteTarget.item.name}".`);
      } else {
        await api.deleteFollowup(deleteTarget.item.id);
        showBanner('success', `Deleted follow-up "${deleteTarget.item.title}".`);
      }
      await loadAllData({ silent: true });
    } catch (err) {
      showBanner('error', err.message || 'Delete operation failed.');
    }
  };

  const navigateTo = (tab, { statusFilter } = {}) => {
    setActiveTab(tab);
    if (statusFilter) {
      setFollowupStatusFilter(statusFilter);
    }
    setMobileMenuOpen(false);
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'customers', label: 'Customers', icon: Users, badge: customers.length },
    { id: 'followups', label: 'Follow-ups', icon: ListChecks, badge: dashboard.pendingFollowups },
  ];

  const pageMeta = {
    dashboard: {
      title: 'Dashboard',
      subtitle: 'Overview of your customers, pending follow-ups, and overdue tasks.',
    },
    customers: {
      title: 'Customers',
      subtitle: 'Manage client contacts, companies, and create linked follow-ups.',
    },
    followups: {
      title: 'Follow-ups',
      subtitle: 'Track every scheduled follow-up, spot overdue tasks, and mark them complete.',
    },
  }[activeTab];

  return (
    <div className="app-shell">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside className={`sidebar ${mobileMenuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-logo">
            <Sparkles size={20} />
          </div>
          <div>
            <div className="brand-name">FollowUp CRM</div>
            <div className="brand-tag">Customer & Task Hub</div>
          </div>
          <button
            type="button"
            className="icon-btn mobile-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? 'nav-item-active' : ''}`}
                onClick={() => navigateTo(item.id)}
              >
                <Icon size={18} />
                <span className="nav-label">{item.label}</span>
                {typeof item.badge === 'number' && (
                  <span className="nav-badge">{item.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="mcp-status-card">
            <div className="mcp-status-header">
              <span className="status-dot" />
              <span>MCP Server Ready</span>
            </div>
            <p className="mcp-status-text">
              Claude connects at <code>/mcp</code> via Streamable HTTP to create and manage CRM records.
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div>
              <h1 className="page-title">{pageMeta.title}</h1>
              <p className="page-subtitle">{pageMeta.subtitle}</p>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => loadAllData({ silent: true })}
              disabled={refreshing || loading}
              title="Refresh data from Supabase"
            >
              <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
              <span>Refresh</span>
            </button>

            {activeTab === 'customers' ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCustomerModal({ open: true, customer: null })}
                disabled={!health.supabaseConfigured}
              >
                <Plus size={16} />
                <span>Add Customer</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  setFollowupModal({ open: true, followup: null, defaultCustomerId: '' })
                }
                disabled={!health.supabaseConfigured || customers.length === 0}
                title={
                  customers.length === 0
                    ? 'Add a customer first before creating a follow-up'
                    : 'Create a new follow-up'
                }
              >
                <Plus size={16} />
                <span>Add Follow-up</span>
              </button>
            )}
          </div>
        </header>

        <main className="content-container">
          {!health.supabaseConfigured && (
            <div className="alert alert-warning setup-alert">
              <AlertCircle size={20} />
              <div>
                <strong>Supabase is not configured yet.</strong>
                <p>
                  Add <code>SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> to your{' '}
                  <code>.env</code> file, run <code>supabase/schema.sql</code> in Supabase SQL Editor,
                  and restart the server.
                </p>
              </div>
            </div>
          )}

          {banner && (
            <div className={`alert ${banner.type === 'error' ? 'alert-error' : 'alert-success'}`}>
              {banner.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
              <span>{banner.text}</span>
              <button
                type="button"
                className="alert-close"
                onClick={() => setBanner(null)}
                aria-label="Dismiss message"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {loading ? (
            <div className="loading-state">
              <div className="spinner" />
              <p>Loading FollowUp CRM...</p>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <div className="dashboard-view">
                  <section className="stats-grid" aria-label="CRM Summary Metrics">
                    <button
                      type="button"
                      className="stat-card"
                      onClick={() => navigateTo('customers')}
                    >
                      <div className="stat-icon stat-icon-indigo">
                        <Users size={20} />
                      </div>
                      <div className="stat-content">
                        <span className="stat-label">Total Customers</span>
                        <span className="stat-value">{dashboard.totalCustomers}</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="stat-card"
                      onClick={() => navigateTo('followups', { statusFilter: 'Pending' })}
                    >
                      <div className="stat-icon stat-icon-blue">
                        <Clock size={20} />
                      </div>
                      <div className="stat-content">
                        <span className="stat-label">Pending Follow-ups</span>
                        <span className="stat-value">{dashboard.pendingFollowups}</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      className="stat-card"
                      onClick={() => navigateTo('followups', { statusFilter: 'Completed' })}
                    >
                      <div className="stat-icon stat-icon-green">
                        <CheckCircle2 size={20} />
                      </div>
                      <div className="stat-content">
                        <span className="stat-label">Completed Follow-ups</span>
                        <span className="stat-value">{dashboard.completedFollowups}</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`stat-card ${
                        dashboard.overdueFollowups > 0 ? 'stat-card-overdue' : ''
                      }`}
                      onClick={() => navigateTo('followups', { statusFilter: 'Overdue' })}
                    >
                      <div className="stat-icon stat-icon-red">
                        <AlertCircle size={20} />
                      </div>
                      <div className="stat-content">
                        <span className="stat-label">Overdue Follow-ups</span>
                        <span className="stat-value">{dashboard.overdueFollowups}</span>
                      </div>
                    </button>
                  </section>

                  <section className="panel">
                    <div className="panel-header">
                      <div>
                        <h2 className="panel-title">Priority & Upcoming Follow-ups</h2>
                        <p className="panel-subtitle">
                          Pending follow-ups ordered by earliest due date.
                        </p>
                      </div>
                      <div className="panel-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => navigateTo('followups', { statusFilter: 'All' })}
                        >
                          View All Follow-ups
                        </button>
                      </div>
                    </div>

                    {dashboard.upcomingFollowups.length === 0 ? (
                      <div className="empty-state">
                        <div className="empty-icon">
                          <ListChecks size={28} />
                        </div>
                        <h3>You are all caught up!</h3>
                        <p>
                          {customers.length === 0
                            ? 'Add your first customer or ask Claude via MCP to create a customer and follow-up.'
                            : 'No pending follow-ups right now. Schedule a new follow-up to stay on top of client outreach.'}
                        </p>
                        {customers.length === 0 ? (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => setCustomerModal({ open: true, customer: null })}
                            disabled={!health.supabaseConfigured}
                          >
                            <Plus size={16} />
                            <span>Add First Customer</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() =>
                              setFollowupModal({
                                open: true,
                                followup: null,
                                defaultCustomerId: '',
                              })
                            }
                          >
                            <Plus size={16} />
                            <span>Schedule Follow-up</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Follow-up</th>
                              <th>Customer</th>
                              <th>Due Date</th>
                              <th>Status</th>
                              <th className="th-actions">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dashboard.upcomingFollowups.map((item) => (
                              <tr
                                key={item.id}
                                className={item.is_overdue ? 'row-overdue' : ''}
                              >
                                <td>
                                  <div className="cell-primary">{item.title}</div>
                                  {item.description && (
                                    <div className="cell-secondary">{item.description}</div>
                                  )}
                                </td>
                                <td>
                                  <div className="cell-primary">
                                    {item.customer_name || 'Unknown Customer'}
                                  </div>
                                  {item.customer_company && (
                                    <div className="cell-secondary">{item.customer_company}</div>
                                  )}
                                </td>
                                <td>
                                  <div className="date-cell">
                                    <Calendar size={14} />
                                    <span>{formatDate(item.due_date)}</span>
                                    {item.is_overdue && (
                                      <span className="badge badge-overdue">Overdue</span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <span
                                    className={`badge ${
                                      item.status === 'Completed'
                                        ? 'badge-completed'
                                        : 'badge-pending'
                                    }`}
                                  >
                                    {item.status}
                                  </span>
                                </td>
                                <td className="td-actions">
                                  <div className="row-actions">
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      onClick={() => handleToggleFollowupStatus(item)}
                                      title="Mark Completed"
                                    >
                                      <CheckCircle2 size={15} />
                                      <span>Complete</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      onClick={() =>
                                        setFollowupModal({
                                          open: true,
                                          followup: item,
                                          defaultCustomerId: '',
                                        })
                                      }
                                      title="Edit follow-up"
                                    >
                                      <Edit3 size={15} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {activeTab === 'customers' && (
                <div className="panel">
                  <div className="toolbar">
                    <div className="search-box">
                      <Search size={16} />
                      <input
                        type="text"
                        placeholder="Search customers by name, email, phone, or company..."
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                      />
                      {customerSearch && (
                        <button
                          type="button"
                          className="search-clear"
                          onClick={() => setCustomerSearch('')}
                          aria-label="Clear search"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                    <div className="toolbar-meta">
                      Showing {filteredCustomers.length} of {customers.length} customer(s)
                    </div>
                  </div>

                  {filteredCustomers.length === 0 ? (
                    <div className="empty-state">
                      <div className="empty-icon">
                        <Users size={28} />
                      </div>
                      <h3>
                        {customers.length === 0
                          ? 'No customers yet'
                          : 'No matching customers'}
                      </h3>
                      <p>
                        {customers.length === 0
                          ? 'Add your first customer manually or let Claude create one through MCP.'
                          : 'Try adjusting your search query.'}
                      </p>
                      {customers.length === 0 && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => setCustomerModal({ open: true, customer: null })}
                          disabled={!health.supabaseConfigured}
                        >
                          <Plus size={16} />
                          <span>Add Customer</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Customer</th>
                            <th>Company</th>
                            <th>Contact</th>
                            <th>Added</th>
                            <th className="th-actions">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCustomers.map((customer) => (
                            <tr key={customer.id}>
                              <td>
                                <div className="customer-name-cell">
                                  <div className="avatar">
                                    {customer.name?.charAt(0)?.toUpperCase() || '?'}
                                  </div>
                                  <div>
                                    <div className="cell-primary">{customer.name}</div>
                                    <div className="cell-mono">{customer.id.slice(0, 8)}</div>
                                  </div>
                                </div>
                              </td>
                              <td>
                                {customer.company ? (
                                  <span className="inline-meta">
                                    <Building2 size={14} />
                                    {customer.company}
                                  </span>
                                ) : (
                                  <span className="muted">—</span>
                                )}
                              </td>
                              <td>
                                <div className="contact-stack">
                                  {customer.email && (
                                    <span className="inline-meta">
                                      <Mail size={13} />
                                      {customer.email}
                                    </span>
                                  )}
                                  {customer.phone && (
                                    <span className="inline-meta">
                                      <Phone size={13} />
                                      {customer.phone}
                                    </span>
                                  )}
                                  {!customer.email && !customer.phone && (
                                    <span className="muted">No contact info</span>
                                  )}
                                </div>
                              </td>
                              <td>{formatDate(customer.created_at)}</td>
                              <td className="td-actions">
                                <div className="row-actions">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() =>
                                      setFollowupModal({
                                        open: true,
                                        followup: null,
                                        defaultCustomerId: customer.id,
                                      })
                                    }
                                    title="Add follow-up for this customer"
                                  >
                                    <Plus size={14} />
                                    <span>Follow-up</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    onClick={() =>
                                      setCustomerModal({ open: true, customer })
                                    }
                                    title="Edit customer"
                                  >
                                    <Edit3 size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn icon-btn-danger"
                                    onClick={() =>
                                      setDeleteTarget({ type: 'customer', item: customer })
                                    }
                                    title="Delete customer"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'followups' && (
                <div className="panel">
                  <div className="toolbar toolbar-wrap">
                    <div className="filter-pills" role="tablist" aria-label="Filter follow-ups by status">
                      {['All', 'Pending', 'Overdue', 'Completed'].map((status) => (
                        <button
                          key={status}
                          type="button"
                          className={`pill-btn ${
                            followupStatusFilter === status ? 'pill-btn-active' : ''
                          } ${status === 'Overdue' ? 'pill-btn-overdue' : ''}`}
                          onClick={() => setFollowupStatusFilter(status)}
                        >
                          {status}
                        </button>
                      ))}
                    </div>

                    <div className="toolbar-filters">
                      <select
                        className="filter-select"
                        value={followupCustomerFilter}
                        onChange={(e) => setFollowupCustomerFilter(e.target.value)}
                        aria-label="Filter by customer"
                      >
                        <option value="">All Customers</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <div className="search-box search-box-compact">
                        <Search size={15} />
                        <input
                          type="text"
                          placeholder="Search follow-ups..."
                          value={followupSearch}
                          onChange={(e) => setFollowupSearch(e.target.value)}
                        />
                        {followupSearch && (
                          <button
                            type="button"
                            className="search-clear"
                            onClick={() => setFollowupSearch('')}
                            aria-label="Clear search"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {filteredFollowups.length === 0 ? (
                    <div className="empty-state">
                      <div className="empty-icon">
                        <ListChecks size={28} />
                      </div>
                      <h3>
                        {followups.length === 0
                          ? 'No follow-ups scheduled yet'
                          : 'No follow-ups match these filters'}
                      </h3>
                      <p>
                        {customers.length === 0
                          ? 'Create a customer first so you can attach follow-ups to them.'
                          : followups.length === 0
                            ? 'Create a follow-up manually or ask Claude via MCP to schedule one.'
                            : 'Try switching the status tab or clearing your filters.'}
                      </p>
                      {customers.length === 0 ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setActiveTab('customers');
                            setCustomerModal({ open: true, customer: null });
                          }}
                          disabled={!health.supabaseConfigured}
                        >
                          <Plus size={16} />
                          <span>Add Customer First</span>
                        </button>
                      ) : followups.length === 0 ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() =>
                            setFollowupModal({
                              open: true,
                              followup: null,
                              defaultCustomerId: '',
                            })
                          }
                        >
                          <Plus size={16} />
                          <span>Add Follow-up</span>
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Task</th>
                            <th>Customer</th>
                            <th>Due Date</th>
                            <th>Status</th>
                            <th className="th-actions">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredFollowups.map((item) => (
                            <tr
                              key={item.id}
                              className={item.is_overdue ? 'row-overdue' : ''}
                            >
                              <td>
                                <div className="cell-primary">{item.title}</div>
                                {item.description && (
                                  <div className="cell-secondary">{item.description}</div>
                                )}
                              </td>
                              <td>
                                <div className="cell-primary">
                                  {item.customer_name || 'Unknown Customer'}
                                </div>
                                {item.customer_company && (
                                  <div className="cell-secondary">{item.customer_company}</div>
                                )}
                              </td>
                              <td>
                                <div className="date-cell">
                                  <Calendar size={14} />
                                  <span>{formatDate(item.due_date)}</span>
                                  {item.is_overdue && (
                                    <span className="badge badge-overdue">Overdue</span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <span
                                  className={`badge ${
                                    item.status === 'Completed'
                                      ? 'badge-completed'
                                      : 'badge-pending'
                                  }`}
                                >
                                  {item.status}
                                </span>
                              </td>
                              <td className="td-actions">
                                <div className="row-actions">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => handleToggleFollowupStatus(item)}
                                  >
                                    <CheckCircle2 size={15} />
                                    <span>
                                      {item.status === 'Completed' ? 'Reopen' : 'Complete'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    onClick={() =>
                                      setFollowupModal({
                                        open: true,
                                        followup: item,
                                        defaultCustomerId: '',
                                      })
                                    }
                                    title="Edit follow-up"
                                  >
                                    <Edit3 size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-btn icon-btn-danger"
                                    onClick={() =>
                                      setDeleteTarget({ type: 'followup', item })
                                    }
                                    title="Delete follow-up"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      <CustomerModal
        isOpen={customerModal.open}
        customer={customerModal.customer}
        onClose={() => setCustomerModal({ open: false, customer: null })}
        onSave={handleSaveCustomer}
      />

      <FollowupModal
        isOpen={followupModal.open}
        followup={followupModal.followup}
        customers={customers}
        defaultCustomerId={followupModal.defaultCustomerId}
        onClose={() =>
          setFollowupModal({ open: false, followup: null, defaultCustomerId: '' })
        }
        onSave={handleSaveFollowup}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title={
          deleteTarget?.type === 'customer' ? 'Delete Customer?' : 'Delete Follow-Up?'
        }
        message={
          deleteTarget?.type === 'customer'
            ? `Are you sure you want to delete "${deleteTarget?.item?.name}"? All follow-ups linked to this customer will also be permanently deleted.`
            : `Are you sure you want to delete "${deleteTarget?.item?.title}"? This action cannot be undone.`
        }
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
