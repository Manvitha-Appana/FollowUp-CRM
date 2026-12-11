import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { crmService } from '../services/crmService.js';

function toolSuccess(message, data) {
  return {
    content: [
      {
        type: 'text',
        text: `${message}\n\n${JSON.stringify(data, null, 2)}`,
      },
    ],
  };
}

function toolError(error) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: `Error: ${message}`,
      },
    ],
  };
}

export function createFollowUpMcpServer(service = crmService) {
  const server = new McpServer({
    name: 'followup-crm-mcp',
    version: '1.0.0',
  });

  // 1. add_customer
  server.registerTool(
    'add_customer',
    {
      title: 'Add Customer',
      description:
        'Create a new customer record in FollowUp CRM. Returns the created customer with its UUID id.',
      inputSchema: {
        name: z.string().min(1).describe('Full name of the customer (required).'),
        email: z.string().optional().describe('Customer email address.'),
        phone: z.string().optional().describe('Customer phone number.'),
        company: z.string().optional().describe('Customer company or organization name.'),
      },
    },
    async (args) => {
      try {
        const customer = await service.createCustomer(args);
        return toolSuccess(
          `Customer "${customer.name}" created successfully with ID: ${customer.id}`,
          { customer }
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  // 2. list_customers
  server.registerTool(
    'list_customers',
    {
      title: 'List Customers',
      description:
        'List customers in FollowUp CRM, optionally filtered by a search string matching name, email, phone, or company.',
      inputSchema: {
        search: z
          .string()
          .optional()
          .describe('Optional search term to filter by name, email, phone, or company.'),
      },
    },
    async (args) => {
      try {
        const customers = await service.listCustomers({ search: args?.search });
        return toolSuccess(`Found ${customers.length} customer(s).`, {
          count: customers.length,
          customers,
        });
      } catch (error) {
        return toolError(error);
      }
    }
  );

  // 3. update_customer
  server.registerTool(
    'update_customer',
    {
      title: 'Update Customer',
      description:
        'Update an existing customer record in FollowUp CRM by customer_id (UUID).',
      inputSchema: {
        customer_id: z.string().describe('UUID of the customer to update (required).'),
        name: z.string().optional().describe('Updated customer name.'),
        email: z.string().optional().describe('Updated customer email address.'),
        phone: z.string().optional().describe('Updated customer phone number.'),
        company: z.string().optional().describe('Updated customer company name.'),
      },
    },
    async ({ customer_id, ...updates }) => {
      try {
        const customer = await service.updateCustomer(customer_id, updates);
        return toolSuccess(
          `Customer "${customer.name}" (ID: ${customer.id}) updated successfully.`,
          { customer }
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  // 4. create_followup
  server.registerTool(
    'create_followup',
    {
      title: 'Create Follow-Up',
      description:
        'Create a new follow-up task linked to an existing customer_id. Validates customer existence and due_date (YYYY-MM-DD).',
      inputSchema: {
        customer_id: z
          .string()
          .describe('UUID of the existing customer this follow-up belongs to (required).'),
        title: z.string().min(1).describe('Short title of the follow-up task (required).'),
        description: z
          .string()
          .optional()
          .describe('Detailed notes or context for the follow-up task.'),
        due_date: z
          .string()
          .describe('Due date in YYYY-MM-DD format, e.g. 2026-12-20 (required).'),
        status: z
          .enum(['Pending', 'Completed'])
          .optional()
          .describe('Follow-up status: "Pending" (default) or "Completed".'),
      },
    },
    async (args) => {
      try {
        const followup = await service.createFollowup(args);
        return toolSuccess(
          `Follow-up "${followup.title}" created successfully with ID: ${followup.id} (Customer: ${followup.customer_name || followup.customer_id}, Due: ${followup.due_date}).`,
          { followup }
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  // 5. list_followups
  server.registerTool(
    'list_followups',
    {
      title: 'List Follow-Ups',
      description:
        'List follow-up tasks with customer details and overdue flags. Optionally filter by customer_id, status, or overdue_only.',
      inputSchema: {
        customer_id: z.string().optional().describe('Filter follow-ups by customer UUID.'),
        status: z
          .enum(['Pending', 'Completed', 'All'])
          .optional()
          .describe('Filter by status ("Pending", "Completed", or "All").'),
        overdue_only: z
          .boolean()
          .optional()
          .describe('If true, only return pending follow-ups whose due_date is in the past.'),
      },
    },
    async (args) => {
      try {
        const followups = await service.listFollowups({
          customer_id: args?.customer_id,
          status: args?.status,
          overdue_only: args?.overdue_only,
        });
        return toolSuccess(`Found ${followups.length} follow-up(s).`, {
          count: followups.length,
          followups,
        });
      } catch (error) {
        return toolError(error);
      }
    }
  );

  // 6. update_followup
  server.registerTool(
    'update_followup',
    {
      title: 'Update Follow-Up',
      description:
        'Update an existing follow-up task by followup_id (UUID). Can change title, description, due_date, status, or customer_id.',
      inputSchema: {
        followup_id: z.string().describe('UUID of the follow-up task to update (required).'),
        customer_id: z.string().optional().describe('New customer UUID if reassigning.'),
        title: z.string().optional().describe('Updated follow-up title.'),
        description: z.string().optional().describe('Updated follow-up description.'),
        due_date: z.string().optional().describe('Updated due date in YYYY-MM-DD format.'),
        status: z
          .enum(['Pending', 'Completed'])
          .optional()
          .describe('Updated status: "Pending" or "Completed".'),
      },
    },
    async ({ followup_id, ...updates }) => {
      try {
        const followup = await service.updateFollowup(followup_id, updates);
        return toolSuccess(
          `Follow-up "${followup.title}" (ID: ${followup.id}) updated successfully.`,
          { followup }
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  // 7. complete_followup
  server.registerTool(
    'complete_followup',
    {
      title: 'Complete Follow-Up',
      description: 'Mark an existing follow-up task as Completed by followup_id (UUID).',
      inputSchema: {
        followup_id: z.string().describe('UUID of the follow-up task to mark Completed (required).'),
      },
    },
    async ({ followup_id }) => {
      try {
        const followup = await service.completeFollowup(followup_id);
        return toolSuccess(
          `Follow-up "${followup.title}" (ID: ${followup.id}) marked as Completed.`,
          { followup }
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  // 8. delete_followup
  server.registerTool(
    'delete_followup',
    {
      title: 'Delete Follow-Up',
      description: 'Permanently delete a follow-up task by followup_id (UUID).',
      inputSchema: {
        followup_id: z.string().describe('UUID of the follow-up task to delete (required).'),
      },
    },
    async ({ followup_id }) => {
      try {
        const deleted = await service.deleteFollowup(followup_id);
        return toolSuccess(
          `Follow-up "${deleted.title}" (ID: ${deleted.id}) deleted successfully.`,
          { deleted }
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  return server;
}

export function mountMcpEndpoint(app, service = crmService) {
  app.post('/mcp', async (req, res) => {
    const server = createFollowUpMcpServer(service);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('MCP POST /mcp error:', error);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal server error handling MCP request.',
          },
          id: null,
        });
      }
    }
  });

  const handleMethodNotAllowed = (_req, res) => {
    res
      .status(405)
      .set('Allow', 'POST')
      .json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Method not allowed. Use POST /mcp for stateless Streamable HTTP MCP requests.',
        },
        id: null,
      });
  };

  app.get('/mcp', handleMethodNotAllowed);
  app.delete('/mcp', handleMethodNotAllowed);
}
