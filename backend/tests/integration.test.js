import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../server.js';
import { createCrmService } from '../services/crmService.js';

/**
 * Lightweight in-memory Supabase query builder for isolated HTTP + MCP integration testing
 * without requiring live Supabase credentials in CI/offline environments.
 */
function createMockSupabase() {
  const tables = {
    customers: [],
    followups: [],
  };

  function makeQuery(tableName) {
    const state = {
      action: 'select',
      payload: null,
      filters: [],
      orExpr: null,
      orders: [],
      head: false,
      count: null,
      singleMode: null,
      selectSpec: '*',
    };

    const builder = {
      select(spec = '*', opts = {}) {
        state.selectSpec = spec;
        if (opts.head) state.head = true;
        if (opts.count) state.count = opts.count;
        return builder;
      },
      insert(rows) {
        state.action = 'insert';
        state.payload = rows;
        return builder;
      },
      update(values) {
        state.action = 'update';
        state.payload = values;
        return builder;
      },
      delete() {
        state.action = 'delete';
        return builder;
      },
      eq(col, val) {
        state.filters.push((row) => row[col] === val);
        return builder;
      },
      or(expr) {
        state.orExpr = expr;
        return builder;
      },
      order(col, { ascending = true } = {}) {
        state.orders.push({ col, ascending });
        return builder;
      },
      single() {
        state.singleMode = 'single';
        return builder;
      },
      maybeSingle() {
        state.singleMode = 'maybeSingle';
        return builder;
      },
      then(resolve, reject) {
        try {
          const result = execute();
          resolve(result);
        } catch (err) {
          reject(err);
        }
      },
    };

    function matchesOr(row, expr) {
      if (!expr) return true;
      const parts = expr.split(',');
      return parts.some((part) => {
        const match = part.match(/^(\w+)\.ilike\.%(.*)%$/);
        if (!match) return false;
        const [, field, pattern] = match;
        const raw = String(row[field] ?? '').toLowerCase();
        const needle = pattern.replace(/\\([%_])/g, '$1').toLowerCase();
        return raw.includes(needle);
      });
    }

    function enrichRow(row) {
      const copy = { ...row };
      if (tableName === 'followups' && state.selectSpec.includes('customers(')) {
        const cust = tables.customers.find((c) => c.id === row.customer_id) || null;
        copy.customers = cust
          ? { id: cust.id, name: cust.name, email: cust.email, company: cust.company }
          : null;
      }
      return copy;
    }

    function execute() {
      const store = tables[tableName];

      if (state.action === 'insert') {
        const inserted = state.payload.map((item) => ({
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          ...item,
        }));
        store.push(...inserted);
        const enriched = inserted.map(enrichRow);
        return {
          data: state.singleMode ? enriched[0] : enriched,
          error: null,
        };
      }

      const matched = store.filter(
        (row) => state.filters.every((fn) => fn(row)) && matchesOr(row, state.orExpr)
      );

      if (state.action === 'update') {
        const updated = [];
        for (const row of matched) {
          Object.assign(row, state.payload);
          updated.push(enrichRow(row));
        }
        return {
          data: state.singleMode ? updated[0] ?? null : updated,
          error: null,
        };
      }

      if (state.action === 'delete') {
        const idsToDelete = new Set(matched.map((r) => r.id));
        tables[tableName] = store.filter((r) => !idsToDelete.has(r.id));
        if (tableName === 'customers') {
          tables.followups = tables.followups.filter(
            (f) => !idsToDelete.has(f.customer_id)
          );
        }
        return { data: matched, error: null };
      }

      // select
      let rows = matched.map(enrichRow);
      for (const { col, ascending } of [...state.orders].reverse()) {
        rows.sort((a, b) => {
          const av = a[col] ?? '';
          const bv = b[col] ?? '';
          if (av < bv) return ascending ? -1 : 1;
          if (av > bv) return ascending ? 1 : -1;
          return 0;
        });
      }

      if (state.head) {
        return { data: null, count: rows.length, error: null };
      }
      if (state.singleMode === 'maybeSingle') {
        return { data: rows[0] ?? null, error: null };
      }
      if (state.singleMode === 'single') {
        if (!rows[0]) {
          return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        }
        return { data: rows[0], error: null };
      }
      return { data: rows, count: rows.length, error: null };
    }

    return builder;
  }

  return {
    from(tableName) {
      return makeQuery(tableName);
    },
  };
}

let server;
let baseUrl;
let mcpClient;
let mcpTransport;

before(async () => {
  const mockDb = createMockSupabase();
  const service = createCrmService(() => mockDb);
  const app = createApp({ service, serveStatic: false });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  mcpTransport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`));
  mcpClient = new Client({ name: 'integration-test-client', version: '1.0.0' });
  await mcpClient.connect(mcpTransport);
});

after(async () => {
  await mcpTransport?.close().catch(() => {});
  await mcpClient?.close().catch(() => {});
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('REST API health endpoint responds with ok', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, 'followup-crm');
});

test('MCP server exposes all 8 required CRM tools', async () => {
  const { tools } = await mcpClient.listTools();
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, [
    'add_customer',
    'complete_followup',
    'create_followup',
    'delete_followup',
    'list_customers',
    'list_followups',
    'update_customer',
    'update_followup',
  ]);
});

test('End-to-end MCP -> Database -> Dashboard REST API -> Edit -> MCP verification', async () => {
  // 1. Create customer via MCP
  const addCustRes = await mcpClient.callTool({
    name: 'add_customer',
    arguments: {
      name: 'Maya Lin',
      email: 'maya@northstar.io',
      phone: '+1-555-0192',
      company: 'Northstar Design',
    },
  });
  assert.equal(addCustRes.isError, undefined);
  const custPayload = JSON.parse(addCustRes.content[0].text.split('\n\n')[1]);
  const customerId = custPayload.customer.id;
  assert.ok(customerId);

  // 2. Verify customer appears in REST API (dashboard)
  const restCustomersRes = await fetch(`${baseUrl}/api/customers?search=Northstar`);
  assert.equal(restCustomersRes.status, 200);
  const restCustomers = await restCustomersRes.json();
  assert.equal(restCustomers.customers.length, 1);
  assert.equal(restCustomers.customers[0].id, customerId);

  // 3. Create overdue follow-up via MCP
  const createFollowupRes = await mcpClient.callTool({
    name: 'create_followup',
    arguments: {
      customer_id: customerId,
      title: 'Send Q1 Retainer Proposal',
      description: 'Include tier B pricing.',
      due_date: '2020-01-15',
    },
  });
  assert.equal(createFollowupRes.isError, undefined);
  const followupPayload = JSON.parse(createFollowupRes.content[0].text.split('\n\n')[1]);
  const followupId = followupPayload.followup.id;
  assert.equal(followupPayload.followup.status, 'Pending');
  assert.equal(followupPayload.followup.is_overdue, true);

  // 4. Verify dashboard stats reflect MCP records
  const dashRes = await fetch(`${baseUrl}/api/dashboard`);
  assert.equal(dashRes.status, 200);
  const dash = await dashRes.json();
  assert.equal(dash.totalCustomers, 1);
  assert.equal(dash.pendingFollowups, 1);
  assert.equal(dash.overdueFollowups, 1);
  assert.equal(dash.completedFollowups, 0);

  // 5. Edit follow-up via REST API (simulating user editing in Web Dashboard)
  const updateRestRes = await fetch(`${baseUrl}/api/followups/${followupId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Send Q1 Retainer Proposal (Revised)',
      due_date: '2099-12-31',
    }),
  });
  assert.equal(updateRestRes.status, 200);
  const updatedRest = await updateRestRes.json();
  assert.equal(updatedRest.followup.title, 'Send Q1 Retainer Proposal (Revised)');
  assert.equal(updatedRest.followup.is_overdue, false);

  // 6. Verify MCP list_followups sees the web dashboard edit
  const mcpListFollowups = await mcpClient.callTool({
    name: 'list_followups',
    arguments: { customer_id: customerId },
  });
  const listFollowupData = JSON.parse(mcpListFollowups.content[0].text.split('\n\n')[1]);
  assert.equal(listFollowupData.count, 1);
  assert.equal(
    listFollowupData.followups[0].title,
    'Send Q1 Retainer Proposal (Revised)'
  );

  // 7. Test update_customer via MCP
  const updateCustMcp = await mcpClient.callTool({
    name: 'update_customer',
    arguments: { customer_id: customerId, company: 'Northstar Studio' },
  });
  assert.equal(updateCustMcp.isError, undefined);

  // 8. Test list_customers via MCP
  const listCustMcp = await mcpClient.callTool({
    name: 'list_customers',
    arguments: { search: 'Studio' },
  });
  const listCustData = JSON.parse(listCustMcp.content[0].text.split('\n\n')[1]);
  assert.equal(listCustData.count, 1);
  assert.equal(listCustData.customers[0].company, 'Northstar Studio');

  // 9. Test update_followup via MCP
  const updateFollowupMcp = await mcpClient.callTool({
    name: 'update_followup',
    arguments: { followup_id: followupId, description: 'Updated via MCP' },
  });
  assert.equal(updateFollowupMcp.isError, undefined);

  // 10. Test complete_followup via MCP
  const completeMcp = await mcpClient.callTool({
    name: 'complete_followup',
    arguments: { followup_id: followupId },
  });
  assert.equal(completeMcp.isError, undefined);
  const completedData = JSON.parse(completeMcp.content[0].text.split('\n\n')[1]);
  assert.equal(completedData.followup.status, 'Completed');

  // 11. Verify dashboard completed count updated
  const dashAfterComplete = await (await fetch(`${baseUrl}/api/dashboard`)).json();
  assert.equal(dashAfterComplete.completedFollowups, 1);
  assert.equal(dashAfterComplete.pendingFollowups, 0);

  // 12. Test delete_followup via MCP
  const deleteMcp = await mcpClient.callTool({
    name: 'delete_followup',
    arguments: { followup_id: followupId },
  });
  assert.equal(deleteMcp.isError, undefined);

  const dashAfterDelete = await (await fetch(`${baseUrl}/api/dashboard`)).json();
  assert.equal(dashAfterDelete.completedFollowups, 0);

  // 13. Delete customer via REST API
  const delCustRes = await fetch(`${baseUrl}/api/customers/${customerId}`, {
    method: 'DELETE',
  });
  assert.equal(delCustRes.status, 200);
});

test('Validation rejects invalid UUIDs, missing customers, and bad calendar dates', async () => {
  // Invalid date via MCP
  const badDateRes = await mcpClient.callTool({
    name: 'create_followup',
    arguments: {
      customer_id: '00000000-0000-4000-8000-000000000000',
      title: 'Bad Date Test',
      due_date: '2026-02-30',
    },
  });
  assert.equal(badDateRes.isError, true);

  // Invalid UUID via REST
  const badUuidRest = await fetch(`${baseUrl}/api/customers/not-a-uuid`);
  assert.equal(badUuidRest.status, 400);

  // Missing customer on REST POST /api/followups
  const missingCustRest = await fetch(`${baseUrl}/api/followups`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customer_id: '11111111-1111-4111-8111-111111111111',
      title: 'Should fail',
      due_date: '2026-12-20',
    }),
  });
  assert.equal(missingCustRest.status, 404);
});
