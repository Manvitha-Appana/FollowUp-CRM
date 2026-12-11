# FollowUp CRM

FollowUp CRM is a full-stack customer follow-up management platform for freelancers, agencies, and small businesses. It lets you manage customers and follow-ups in a modern web dashboard **and** lets Claude create, read, update, complete, and delete real CRM records via the Model Context Protocol (MCP) over Streamable HTTP.

> **No AI APIs inside the app:** FollowUp CRM contains zero AI keys or LLM inference. Claude does all the reasoning externally and calls the CRM's `/mcp` endpoint directly.

---

## Tech Stack

- **Frontend:** React + Vite + Modern CSS (`frontend/`)
- **Backend:** Node.js + Express (`backend/`)
- **Database:** Supabase PostgreSQL (`supabase/schema.sql`)
- **MCP Server:** Official `@modelcontextprotocol/sdk` using `StreamableHTTPServerTransport` at `/mcp`
- **Deployment:** Single Render Web Service (`render.yaml`)

---

## Project Structure

```text
FollowUp-CRM/
├── backend/
│   ├── db/supabaseClient.js       # Supabase service-role client
│   ├── mcp/mcpServer.js           # MCP server + 8 CRM tools at /mcp
│   ├── routes/api.js              # Express REST API (/api/*)
│   ├── services/crmService.js     # Shared validation & Supabase data layer
│   ├── tests/
│   │   ├── integration.test.js    # Automated REST + MCP HTTP integration tests
│   │   └── live-supabase.test.js  # Optional E2E check against your live Supabase DB
│   ├── utils/validation.js        # UUID, date, email, status validation
│   └── server.js                  # Express entrypoint (API + MCP + static frontend)
├── frontend/
│   ├── src/
│   │   ├── components/            # Modals (Customer, Follow-up, Confirm)
│   │   ├── api.js                 # Frontend API client
│   │   ├── App.jsx                # Dashboard, Customers & Follow-ups views
│   │   └── index.css              # Modern SaaS styling
│   └── vite.config.js             # Dev proxy for /api and /mcp
├── supabase/
│   └── schema.sql                 # PostgreSQL tables, constraints, indexes, RLS
├── .env.example                   # Environment variable template
├── render.yaml                    # Render single web service config
└── package.json                   # Root scripts (dev, build, start, test)
```

---

## Step 1: Set Up Supabase (Database)

1. Go to [https://supabase.com](https://supabase.com) and create a free account (or sign in).
2. Click **New Project**, choose a name (e.g. `followup-crm`), set a database password, and create the project.
3. Open **SQL Editor** in the left sidebar → click **New Query**.
4. Copy the entire contents of [`supabase/schema.sql`](./supabase/schema.sql), paste it into the SQL Editor, and click **Run**.
   - This creates the `customers` and `followups` tables with UUID primary keys, foreign keys (`ON DELETE CASCADE`), indexes, and Row Level Security enabled.
5. Go to **Project Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **service_role secret key** → `SUPABASE_SERVICE_ROLE_KEY`

> **Security note:** Never put `SUPABASE_SERVICE_ROLE_KEY` in frontend code or commit `.env` to GitHub. It stays strictly on the backend server.

---

## Step 2: Run Locally

1. **Install dependencies** (root + frontend):

```bash
npm install
npm install --prefix frontend
```

2. **Create your `.env` file** from `.env.example`:

```bash
cp .env.example .env
```

Edit `.env` and fill in your real Supabase values:

```env
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
PORT=3001
```

3. **Start the app in development mode** (runs Express backend on `3001` and Vite frontend on `5173`):

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

4. **Test a production build locally:**

```bash
npm run build
npm start
```

Open [http://localhost:3001](http://localhost:3001). Express serves both the built React app, `/api/*`, and `/mcp`.

---

## Step 3: Deploy to Render (Single Web Service)

1. Push this project to a GitHub repository (ensure `.env` is ignored — `.gitignore` already excludes it).
2. Sign in to [https://render.com](https://render.com) → click **New + → Web Service**.
3. Connect your GitHub repository.
4. Configure the service:
   - **Runtime:** `Node`
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
5. Add **Environment Variables** in Render:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key
   - `PORT` = `10000` *(Render sets `PORT` automatically, so you can leave it or set `10000`)*
6. Click **Create Web Service**. Once deployed, Render gives you a public URL like:
   - `https://followup-crm.onrender.com`

---

## Step 4: Connect Claude to the MCP Server

### Public MCP Endpoint URL Format

Once deployed on Render, your MCP Streamable HTTP endpoint is:

```text
https://<your-render-service-name>.onrender.com/mcp
```

For example:

```text
https://followup-crm.onrender.com/mcp
```

*(For local testing with an HTTPS tunnel such as ngrok or cloudflared, it is `https://<your-tunnel-domain>/mcp`.)*

### Connecting in Claude (Web / Desktop Custom Connector)

1. Open **Claude** → **Settings → Connectors** (or **Customize → Connectors**).
2. Click **Add custom connector**.
3. Enter:
   - **Name:** `FollowUp CRM`
   - **Remote MCP server URL:** `https://<your-render-service-name>.onrender.com/mcp`
4. Save and enable the connector in a new chat.

### Registered MCP Tools

1. `add_customer` — Create a customer (`name`, optional `email`, `phone`, `company`).
2. `list_customers` — List/search customers (`search`).
3. `update_customer` — Update a customer (`customer_id`, optional `name`, `email`, `phone`, `company`).
4. `create_followup` — Create a follow-up (`customer_id`, `title`, `due_date` in `YYYY-MM-DD`, optional `description`, `status`).
5. `list_followups` — List follow-ups (filter by `customer_id`, `status`, `overdue_only`).
6. `update_followup` — Update a follow-up (`followup_id`, optional `customer_id`, `title`, `description`, `due_date`, `status`).
7. `complete_followup` — Mark a follow-up `Completed` (`followup_id`).
8. `delete_followup` — Delete a follow-up (`followup_id`).

---

## Running Tests

Run the automated REST API + MCP Streamable HTTP integration tests:

```bash
npm test
```

If `.env` is configured with your live Supabase database, you can also run the live end-to-end Supabase verification:

```bash
npm run test:live
```

---

## Test Checklist

- [ ] `GET /api/health` returns `{ ok: true, supabaseConfigured: true }`.
- [ ] Add, search, edit, and delete a customer in the **Customers** tab.
- [ ] Create, edit, complete, reopen, and delete a follow-up in the **Follow-ups** tab.
- [ ] Verify overdue follow-ups (pending with past `due_date`) show a red **Overdue** badge and increment the **Overdue Follow-ups** dashboard card.
- [ ] Connect Claude to `https://<your-app>.onrender.com/mcp` and run the sample prompts below.
- [ ] Refresh the web dashboard and verify records created by Claude appear immediately.
- [ ] Edit one of those Claude-created records in the web UI, then ask Claude to list it and verify Claude sees the updated value.

---

## Sample Claude Prompts

1. *"Add a new customer named Maya Lin at Northstar Design (maya@northstar.io, +1-555-0192) and create a follow-up to send the Q1 retainer proposal due on 2026-12-20."*
2. *"List all customers matching Northstar."*
3. *"Show me all pending and overdue follow-ups."*
4. *"Update Maya Lin's follow-up due date to 2026-12-22 and add a note to include the updated pricing tier."*
5. *"Mark Maya Lin's proposal follow-up as completed."*
6. *"Delete the duplicate follow-up I created earlier."*
