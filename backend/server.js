import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import { mountMcpEndpoint } from './mcp/mcpServer.js';
import { createApiRouter } from './routes/api.js';
import { crmService } from './services/crmService.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIST_DIR = path.join(ROOT_DIR, 'frontend', 'dist');

export function createApp({ service = crmService, serveStatic = true } = {}) {
  const app = express();

  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean)
    : null;

  app.use(
    cors({
      origin: allowedOrigins && allowedOrigins.length > 0 ? allowedOrigins : true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Mcp-Session-Id', 'MCP-Protocol-Version'],
      exposedHeaders: ['Mcp-Session-Id'],
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // REST API routes
  app.use('/api', createApiRouter(service));

  // MCP Streamable HTTP endpoint at /mcp
  mountMcpEndpoint(app, service);

  // Serve built React frontend in production (or whenever frontend/dist exists)
  if (serveStatic && fs.existsSync(FRONTEND_DIST_DIR)) {
    app.use(express.static(FRONTEND_DIST_DIR));

    // SPA fallback for client-side routes (never intercept /api or /mcp)
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) {
        return next();
      }
      return res.sendFile(path.join(FRONTEND_DIST_DIR, 'index.html'));
    });
  }

  // Global error handler
  app.use((err, _req, res, _next) => {
    const statusCode = err.statusCode || 500;
    const message = err.message || 'Internal server error';
    if (statusCode >= 500) {
      console.error('[Server Error]', err);
    }
    res.status(statusCode).json({ error: message });
  });

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  const PORT = Number(process.env.PORT) || 3001;
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FollowUp CRM server listening on http://localhost:${PORT}`);
    console.log(`REST API available at http://localhost:${PORT}/api`);
    console.log(`MCP endpoint available at http://localhost:${PORT}/mcp`);
  });
}
