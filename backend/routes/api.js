import express from 'express';
import { isSupabaseConfigured } from '../db/supabaseClient.js';
import { crmService } from '../services/crmService.js';

export function createApiRouter(service = crmService) {
  const router = express.Router();

  const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'followup-crm',
      supabaseConfigured: isSupabaseConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get(
    '/dashboard',
    asyncHandler(async (_req, res) => {
      const stats = await service.getDashboardStats();
      res.json(stats);
    })
  );

  // Customers CRUD
  router.get(
    '/customers',
    asyncHandler(async (req, res) => {
      const customers = await service.listCustomers({
        search: req.query.search,
      });
      res.json({ customers });
    })
  );

  router.get(
    '/customers/:id',
    asyncHandler(async (req, res) => {
      const customer = await service.getCustomerById(req.params.id);
      res.json({ customer });
    })
  );

  router.post(
    '/customers',
    asyncHandler(async (req, res) => {
      const customer = await service.createCustomer(req.body);
      res.status(201).json({ customer });
    })
  );

  const handleUpdateCustomer = asyncHandler(async (req, res) => {
    const customer = await service.updateCustomer(req.params.id, req.body);
    res.json({ customer });
  });
  router.put('/customers/:id', handleUpdateCustomer);
  router.patch('/customers/:id', handleUpdateCustomer);

  router.delete(
    '/customers/:id',
    asyncHandler(async (req, res) => {
      const customer = await service.deleteCustomer(req.params.id);
      res.json({ deleted: true, customer });
    })
  );

  // Follow-ups CRUD
  router.get(
    '/followups',
    asyncHandler(async (req, res) => {
      const followups = await service.listFollowups({
        customer_id: req.query.customer_id,
        status: req.query.status,
        overdue_only: req.query.overdue_only,
      });
      res.json({ followups });
    })
  );

  router.get(
    '/followups/:id',
    asyncHandler(async (req, res) => {
      const followup = await service.getFollowupById(req.params.id);
      res.json({ followup });
    })
  );

  router.post(
    '/followups',
    asyncHandler(async (req, res) => {
      const followup = await service.createFollowup(req.body);
      res.status(201).json({ followup });
    })
  );

  const handleUpdateFollowup = asyncHandler(async (req, res) => {
    const followup = await service.updateFollowup(req.params.id, req.body);
    res.json({ followup });
  });
  router.put('/followups/:id', handleUpdateFollowup);
  router.patch('/followups/:id', handleUpdateFollowup);

  router.delete(
    '/followups/:id',
    asyncHandler(async (req, res) => {
      const followup = await service.deleteFollowup(req.params.id);
      res.json({ deleted: true, followup });
    })
  );

  return router;
}
