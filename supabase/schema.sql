-- FollowUp CRM - Supabase PostgreSQL Schema
-- Run this entire script in your Supabase project's SQL Editor.

-- Enable pgcrypto/uuid generation if not already enabled
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Customers table
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  email TEXT,
  phone TEXT,
  company TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Follow-ups table
CREATE TABLE IF NOT EXISTS public.followups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  description TEXT,
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast lookups and sorting
CREATE INDEX IF NOT EXISTS idx_customers_created_at ON public.customers (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_customers_name ON public.customers (name);
CREATE INDEX IF NOT EXISTS idx_followups_customer_id ON public.followups (customer_id);
CREATE INDEX IF NOT EXISTS idx_followups_due_date ON public.followups (due_date ASC);
CREATE INDEX IF NOT EXISTS idx_followups_status ON public.followups (status);

-- Row Level Security (RLS)
-- Enabling RLS with no public/anon policies protects the tables from direct client-side access.
-- Our Express backend connects with SUPABASE_SERVICE_ROLE_KEY, which safely bypasses RLS on the server.
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.followups ENABLE ROW LEVEL SECURITY;
