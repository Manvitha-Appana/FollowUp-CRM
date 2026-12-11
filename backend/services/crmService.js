import { getSupabaseClient } from '../db/supabaseClient.js';
import {
  NotFoundError,
  ValidationError,
  assertRequiredString,
  assertValidUUID,
  getTodayDateString,
  isFollowupOverdue,
  normalizeAndValidateDate,
  normalizeOptionalString,
  validateOptionalEmail,
  validateStatus,
} from '../utils/validation.js';

function handleSupabaseError(error, contextMessage) {
  if (!error) return;
  const err = new Error(`${contextMessage}: ${error.message}`);
  err.statusCode = error.code === 'PGRST116' ? 404 : 500;
  throw err;
}

function enrichFollowup(row, today = getTodayDateString()) {
  if (!row) return null;
  const customer = row.customers || null;
  const { customers: _ignored, ...rest } = row;
  return {
    ...rest,
    customer_name: customer?.name ?? null,
    customer_email: customer?.email ?? null,
    customer_company: customer?.company ?? null,
    customer,
    is_overdue: isFollowupOverdue(row, today),
  };
}

export function createCrmService(clientProvider = getSupabaseClient) {
  const db = () => clientProvider();

  async function listCustomers({ search } = {}) {
    let query = db()
      .from('customers')
      .select('id, name, email, phone, company, created_at')
      .order('created_at', { ascending: false });

    const trimmedSearch = typeof search === 'string' ? search.trim() : '';
    if (trimmedSearch.length > 0) {
      const escaped = trimmedSearch.replace(/[%_]/g, '\\$&');
      query = query.or(
        `name.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%,company.ilike.%${escaped}%`
      );
    }

    const { data, error } = await query;
    handleSupabaseError(error, 'Failed to list customers');
    return data || [];
  }

  async function getCustomerById(id) {
    const validId = assertValidUUID(id, 'customer_id');
    const { data, error } = await db()
      .from('customers')
      .select('id, name, email, phone, company, created_at')
      .eq('id', validId)
      .maybeSingle();

    handleSupabaseError(error, 'Failed to fetch customer');
    if (!data) {
      throw new NotFoundError(`Customer with ID ${validId} was not found.`);
    }
    return data;
  }

  async function createCustomer(payload = {}) {
    const name = assertRequiredString(payload.name, 'name');
    const email = validateOptionalEmail(payload.email) ?? null;
    const phone = normalizeOptionalString(payload.phone) ?? null;
    const company = normalizeOptionalString(payload.company) ?? null;

    const { data, error } = await db()
      .from('customers')
      .insert([{ name, email, phone, company }])
      .select('id, name, email, phone, company, created_at')
      .single();

    handleSupabaseError(error, 'Failed to create customer');
    return data;
  }

  async function updateCustomer(id, payload = {}) {
    const validId = assertValidUUID(id, 'customer_id');
    await getCustomerById(validId);

    const updates = {};
    if (payload.name !== undefined) {
      updates.name = assertRequiredString(payload.name, 'name');
    }
    if (payload.email !== undefined) {
      updates.email = validateOptionalEmail(payload.email);
    }
    if (payload.phone !== undefined) {
      updates.phone = normalizeOptionalString(payload.phone);
    }
    if (payload.company !== undefined) {
      updates.company = normalizeOptionalString(payload.company);
    }

    if (Object.keys(updates).length === 0) {
      throw new ValidationError(
        'Provide at least one field to update (name, email, phone, or company).'
      );
    }

    const { data, error } = await db()
      .from('customers')
      .update(updates)
      .eq('id', validId)
      .select('id, name, email, phone, company, created_at')
      .single();

    handleSupabaseError(error, 'Failed to update customer');
    return data;
  }

  async function deleteCustomer(id) {
    const validId = assertValidUUID(id, 'customer_id');
    const existing = await getCustomerById(validId);

    const { error } = await db().from('customers').delete().eq('id', validId);
    handleSupabaseError(error, 'Failed to delete customer');
    return existing;
  }

  async function listFollowups({ customer_id, status, overdue_only } = {}) {
    let query = db()
      .from('followups')
      .select(
        'id, customer_id, title, description, due_date, status, created_at, customers(id, name, email, company)'
      )
      .order('due_date', { ascending: true })
      .order('created_at', { ascending: false });

    if (customer_id !== undefined && customer_id !== null && customer_id !== '') {
      const validCustomerId = assertValidUUID(customer_id, 'customer_id');
      query = query.eq('customer_id', validCustomerId);
    }

    if (status !== undefined && status !== null && status !== '' && status !== 'All') {
      const validStatus = validateStatus(status);
      query = query.eq('status', validStatus);
    }

    const { data, error } = await query;
    handleSupabaseError(error, 'Failed to list follow-ups');

    const today = getTodayDateString();
    const enriched = (data || []).map((row) => enrichFollowup(row, today));

    if (overdue_only === true || overdue_only === 'true') {
      return enriched.filter((item) => item.is_overdue);
    }

    return enriched;
  }

  async function getFollowupById(id) {
    const validId = assertValidUUID(id, 'followup_id');
    const { data, error } = await db()
      .from('followups')
      .select(
        'id, customer_id, title, description, due_date, status, created_at, customers(id, name, email, company)'
      )
      .eq('id', validId)
      .maybeSingle();

    handleSupabaseError(error, 'Failed to fetch follow-up');
    if (!data) {
      throw new NotFoundError(`Follow-up with ID ${validId} was not found.`);
    }
    return enrichFollowup(data);
  }

  async function createFollowup(payload = {}) {
    const customerId = assertValidUUID(payload.customer_id, 'customer_id');
    await getCustomerById(customerId);

    const title = assertRequiredString(payload.title, 'title');
    const description = normalizeOptionalString(payload.description) ?? null;
    const dueDate = normalizeAndValidateDate(payload.due_date, 'due_date');
    const status = validateStatus(payload.status, 'Pending');

    const { data, error } = await db()
      .from('followups')
      .insert([
        {
          customer_id: customerId,
          title,
          description,
          due_date: dueDate,
          status,
        },
      ])
      .select(
        'id, customer_id, title, description, due_date, status, created_at, customers(id, name, email, company)'
      )
      .single();

    handleSupabaseError(error, 'Failed to create follow-up');
    return enrichFollowup(data);
  }

  async function updateFollowup(id, payload = {}) {
    const validId = assertValidUUID(id, 'followup_id');
    await getFollowupById(validId);

    const updates = {};
    if (payload.customer_id !== undefined) {
      const validCustomerId = assertValidUUID(payload.customer_id, 'customer_id');
      await getCustomerById(validCustomerId);
      updates.customer_id = validCustomerId;
    }
    if (payload.title !== undefined) {
      updates.title = assertRequiredString(payload.title, 'title');
    }
    if (payload.description !== undefined) {
      updates.description = normalizeOptionalString(payload.description);
    }
    if (payload.due_date !== undefined) {
      updates.due_date = normalizeAndValidateDate(payload.due_date, 'due_date');
    }
    if (payload.status !== undefined) {
      updates.status = validateStatus(payload.status);
    }

    if (Object.keys(updates).length === 0) {
      throw new ValidationError(
        'Provide at least one field to update (customer_id, title, description, due_date, or status).'
      );
    }

    const { data, error } = await db()
      .from('followups')
      .update(updates)
      .eq('id', validId)
      .select(
        'id, customer_id, title, description, due_date, status, created_at, customers(id, name, email, company)'
      )
      .single();

    handleSupabaseError(error, 'Failed to update follow-up');
    return enrichFollowup(data);
  }

  async function completeFollowup(id) {
    return updateFollowup(id, { status: 'Completed' });
  }

  async function deleteFollowup(id) {
    const validId = assertValidUUID(id, 'followup_id');
    const existing = await getFollowupById(validId);

    const { error } = await db().from('followups').delete().eq('id', validId);
    handleSupabaseError(error, 'Failed to delete follow-up');
    return existing;
  }

  async function getDashboardStats() {
    const [customersResult, followups] = await Promise.all([
      db().from('customers').select('id', { count: 'exact', head: true }),
      listFollowups(),
    ]);

    handleSupabaseError(customersResult.error, 'Failed to count customers');

    const totalCustomers = customersResult.count ?? 0;
    let pendingFollowups = 0;
    let completedFollowups = 0;
    let overdueFollowups = 0;

    for (const item of followups) {
      if (item.status === 'Completed') {
        completedFollowups += 1;
      } else {
        pendingFollowups += 1;
        if (item.is_overdue) {
          overdueFollowups += 1;
        }
      }
    }

    const upcomingAndOverdue = followups
      .filter((item) => item.status === 'Pending')
      .slice(0, 6);

    return {
      totalCustomers,
      pendingFollowups,
      completedFollowups,
      overdueFollowups,
      upcomingFollowups: upcomingAndOverdue,
    };
  }

  return {
    listCustomers,
    getCustomerById,
    createCustomer,
    updateCustomer,
    deleteCustomer,
    listFollowups,
    getFollowupById,
    createFollowup,
    updateFollowup,
    completeFollowup,
    deleteFollowup,
    getDashboardStats,
  };
}

export const crmService = createCrmService();
