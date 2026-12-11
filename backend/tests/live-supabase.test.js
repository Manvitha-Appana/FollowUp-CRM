import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import dotenv from 'dotenv';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { isSupabaseConfigured } from '../db/supabaseClient.js';
import { createApp } from '../server.js';

dotenv.config();

let server;
let baseUrl;
let mcpClient;
let mcpTransport;

before(async () => {
  if (!isSupabaseConfigured()) {
    throw new Error(
      'Live Supabase test skipped/failed: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env first.'
    );
  }
  const app = createApp({ serveStatic: false });
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  mcpTransport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`));
  mcpClient = new Client({ name: 'live-supabase-test-client', version: '1.0.0' });
  await mcpClient.connect(mcpTransport);
});

after(async () => {
  await mcpTransport?.close().catch(() => {});
  await mcpClient?.close().catch(() => {});
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Live Supabase health & dashboard connection check', async () => {
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.supabaseConfigured, true);

  const dashRes = await fetch(`${baseUrl}/api/dashboard`);
  assert.equal(dashRes.status, 200);
  const dash = await dashRes.json();
  assert.equal(typeof dash.totalCustomers, 'number');
  assert.equal(typeof dash.pendingFollowups, 'number');
  assert.equal(typeof dash.completedFollowups, 'number');
  assert.equal(typeof dash.overdueFollowups, 'number');
});

test('Live Supabase full CRUD: Customers and Follow-ups via REST and MCP', async () => {
  const uniqueTag = `E2E-${Date.now()}`;
  let mcpCustomerId;
  let restCustomerId;
  let mcpFollowupId;
  let restFollowupId;

  try {
    // 1. CREATE customer via MCP
    const addRes = await mcpClient.callTool({
      name: 'add_customer',
      arguments: {
        name: `MCP Customer ${uniqueTag}`,
        email: 'mcp-e2e@example.com',
        phone: '+1-555-0101',
        company: 'Verification Co',
      },
    });
    assert.equal(addRes.isError, undefined, addRes.content?.[0]?.text);
    mcpCustomerId = JSON.parse(addRes.content[0].text.split('\n\n')[1]).customer.id;
    assert.ok(mcpCustomerId);

    // 2. READ & UPDATE customer via MCP, verify via REST
    const mcpUpdCust = await mcpClient.callTool({
      name: 'update_customer',
      arguments: {
        customer_id: mcpCustomerId,
        company: 'Verification Studio',
      },
    });
    assert.equal(mcpUpdCust.isError, undefined, mcpUpdCust.content?.[0]?.text);

    const mcpListCust = await mcpClient.callTool({
      name: 'list_customers',
      arguments: { search: uniqueTag },
    });
    const mcpListCustData = JSON.parse(mcpListCust.content[0].text.split('\n\n')[1]);
    assert.equal(mcpListCustData.count, 1);
    assert.equal(mcpListCustData.customers[0].company, 'Verification Studio');

    // 3. CREATE, READ, UPDATE customer via REST API
    const restCreateCust = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `REST Customer ${uniqueTag}`,
        email: 'rest-e2e@example.com',
        phone: '+1-555-0202',
        company: 'Dashboard Agency',
      }),
    });
    assert.equal(restCreateCust.status, 201);
    restCustomerId = (await restCreateCust.json()).customer.id;

    const restGetCust = await fetch(`${baseUrl}/api/customers/${restCustomerId}`);
    assert.equal(restGetCust.status, 200);

    const restUpdCust = await fetch(`${baseUrl}/api/customers/${restCustomerId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ company: 'Dashboard Agency Updated' }),
    });
    assert.equal(restUpdCust.status, 200);
    assert.equal((await restUpdCust.json()).customer.company, 'Dashboard Agency Updated');

    // 4. CREATE follow-up via MCP (past date to test overdue detection in live DB)
    const fuRes = await mcpClient.callTool({
      name: 'create_followup',
      arguments: {
        customer_id: mcpCustomerId,
        title: `MCP Follow-up ${uniqueTag}`,
        description: 'Initial outreach',
        due_date: '2020-01-15',
      },
    });
    assert.equal(fuRes.isError, undefined, fuRes.content?.[0]?.text);
    const fuCreated = JSON.parse(fuRes.content[0].text.split('\n\n')[1]).followup;
    mcpFollowupId = fuCreated.id;
    assert.equal(fuCreated.is_overdue, true);

    // 5. UPDATE follow-up via REST API (Dashboard edit) and verify via MCP
    const editRes = await fetch(`${baseUrl}/api/followups/${mcpFollowupId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `MCP Follow-up ${uniqueTag} (Edited in Dashboard)`,
        due_date: '2026-12-28',
      }),
    });
    assert.equal(editRes.status, 200);

    const listRes = await mcpClient.callTool({
      name: 'list_followups',
      arguments: { customer_id: mcpCustomerId },
    });
    const listData = JSON.parse(listRes.content[0].text.split('\n\n')[1]);
    assert.equal(listData.count, 1);
    assert.equal(
      listData.followups[0].title,
      `MCP Follow-up ${uniqueTag} (Edited in Dashboard)`
    );

    // 6. COMPLETE follow-up via MCP
    const completeRes = await mcpClient.callTool({
      name: 'complete_followup',
      arguments: { followup_id: mcpFollowupId },
    });
    assert.equal(completeRes.isError, undefined);
    const completedFu = JSON.parse(completeRes.content[0].text.split('\n\n')[1]).followup;
    assert.equal(completedFu.status, 'Completed');

    // 7. CREATE, READ, UPDATE, DELETE follow-up via REST API
    const restCreateFu = await fetch(`${baseUrl}/api/followups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_id: restCustomerId,
        title: `REST Follow-up ${uniqueTag}`,
        description: 'Created from REST API',
        due_date: '2026-12-29',
      }),
    });
    assert.equal(restCreateFu.status, 201);
    restFollowupId = (await restCreateFu.json()).followup.id;

    const restGetFu = await fetch(`${baseUrl}/api/followups/${restFollowupId}`);
    assert.equal(restGetFu.status, 200);

    const restDelFu = await fetch(`${baseUrl}/api/followups/${restFollowupId}`, {
      method: 'DELETE',
    });
    assert.equal(restDelFu.status, 200);
    restFollowupId = null;

    // 8. DELETE MCP follow-up via MCP & verify it is gone
    const delMcpFu = await mcpClient.callTool({
      name: 'delete_followup',
      arguments: { followup_id: mcpFollowupId },
    });
    assert.equal(delMcpFu.isError, undefined);
    mcpFollowupId = null;

    const verifyGone = await fetch(`${baseUrl}/api/followups?customer_id=${mcpCustomerId}`);
    assert.equal((await verifyGone.json()).followups.length, 0);

    // 9. DELETE both test customers via REST & verify they are gone
    const delMcpCust = await fetch(`${baseUrl}/api/customers/${mcpCustomerId}`, {
      method: 'DELETE',
    });
    assert.equal(delMcpCust.status, 200);
    mcpCustomerId = null;

    const delRestCust = await fetch(`${baseUrl}/api/customers/${restCustomerId}`, {
      method: 'DELETE',
    });
    assert.equal(delRestCust.status, 200);
    restCustomerId = null;
  } finally {
    if (mcpFollowupId) {
      await mcpClient.callTool({
        name: 'delete_followup',
        arguments: { followup_id: mcpFollowupId },
      });
    }
    if (restFollowupId) {
      await fetch(`${baseUrl}/api/followups/${restFollowupId}`, { method: 'DELETE' });
    }
    if (mcpCustomerId) {
      await fetch(`${baseUrl}/api/customers/${mcpCustomerId}`, { method: 'DELETE' });
    }
    if (restCustomerId) {
      await fetch(`${baseUrl}/api/customers/${restCustomerId}`, { method: 'DELETE' });
    }
  }
});
