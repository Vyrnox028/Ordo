-- ============================================================================
-- Ordo — Business Management Platform
-- External Supabase PostgreSQL Schema, RLS Policies & Private Storage Setup
-- Run this script once in Supabase Dashboard -> SQL Editor.
-- Note: Zero sample/demo business records are inserted. Only plan tiers and
-- system role templates are seeded so new workspaces start completely empty.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. PLANS (catalog — prices & limits editable by platform admin)
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug in ('free', 'starter', 'business')),
  name text not null,
  tagline text not null default '',
  price_inr_monthly integer not null default 0 check (price_inr_monthly >= 0),
  razorpay_plan_id text,
  max_users integer check (max_users is null or max_users > 0),
  max_contacts integer check (max_contacts is null or max_contacts > 0),
  features jsonb not null default '{
    "basic_dashboard": true,
    "tasks": false,
    "invoices": false,
    "analytics": false,
    "custom_permissions": false
  }'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 2. BUSINESSES (tenant root)
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  gstin text,
  address text,
  phone text,
  email text,
  currency text not null default 'INR',
  logo_path text,
  invoice_prefix text not null default 'INV',
  invoice_include_year boolean not null default true,
  invoice_next_number integer not null default 1 check (invoice_next_number >= 1),
  plan_id uuid references public.plans(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe idempotent upgrades for existing databases
alter table public.businesses add column if not exists invoice_prefix text not null default 'INV';
alter table public.businesses add column if not exists invoice_include_year boolean not null default true;
alter table public.businesses add column if not exists invoice_next_number integer not null default 1;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'businesses_invoice_next_number_positive'
  ) then
    alter table public.businesses
      add constraint businesses_invoice_next_number_positive check (invoice_next_number >= 1);
  end if;
end $$;

-- 3. ROLES (system templates where business_id is null, plus custom per-business roles)
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  name text not null,
  description text not null default '',
  permissions jsonb not null default '{
    "crm_read": true,
    "crm_write": true,
    "tasks_read": true,
    "tasks_write": true,
    "team_read": true,
    "team_manage": false,
    "invoices_read": true,
    "invoices_write": false,
    "analytics_read": false,
    "billing_manage": false,
    "audit_read": false,
    "exports_download": true
  }'::jsonb,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists roles_system_name_uidx
  on public.roles (lower(name)) where business_id is null;
create unique index if not exists roles_business_name_uidx
  on public.roles (business_id, lower(name)) where business_id is not null;

-- 4. USERS (workspace profiles linked to Supabase auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  role_id uuid not null references public.roles(id),
  full_name text not null,
  email text not null,
  phone text,
  status text not null default 'active' check (status in ('active', 'invited', 'disabled')),
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists users_business_idx on public.users (business_id);
create index if not exists users_email_idx on public.users (lower(email));

-- 5. TEAM INVITES
create table if not exists public.team_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email text not null,
  role_id uuid not null references public.roles(id),
  invited_by uuid references public.users(id) on delete set null,
  token_hash text not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists team_invites_business_idx on public.team_invites (business_id);
create index if not exists team_invites_email_idx on public.team_invites (lower(email));

-- 6. SUBSCRIPTIONS
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  plan_id uuid not null references public.plans(id),
  status text not null default 'active' check (status in ('active', 'pending', 'cancelled', 'halted', 'completed')),
  razorpay_subscription_id text unique,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_business_idx on public.subscriptions (business_id);

-- 7. CONTACTS (CRM leads and customers)
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  type text not null default 'lead' check (type in ('lead', 'customer')),
  name text not null,
  company text,
  email text,
  phone text,
  gstin text,
  stage text not null default 'new' check (stage in ('new', 'contacted', 'qualified', 'proposal', 'won', 'lost')),
  deal_value numeric(14, 2) not null default 0 check (deal_value >= 0),
  owner_id uuid references public.users(id) on delete set null,
  notes text,
  source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists contacts_business_idx on public.contacts (business_id);
create index if not exists contacts_stage_idx on public.contacts (business_id, stage);
create index if not exists contacts_owner_idx on public.contacts (business_id, owner_id);

-- 8. INTERACTIONS (contact timeline history)
create table if not exists public.interactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  author_id uuid references public.users(id) on delete set null,
  channel text not null default 'note' check (channel in ('call', 'email', 'meeting', 'note', 'status_change')),
  summary text not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists interactions_contact_idx on public.interactions (business_id, contact_id, occurred_at desc);

-- 9. TASKS (assignments, deadlines, priorities, reminders)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  assignee_id uuid references public.users(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  title text not null,
  description text,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  due_at timestamptz,
  remind_in_app boolean not null default true,
  remind_email boolean not null default false,
  reminded_at timestamptz,
  email_reminder_status text not null default 'none' check (email_reminder_status in ('none', 'pending', 'sent', 'skipped_unconfigured', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tasks_business_idx on public.tasks (business_id);
create index if not exists tasks_due_idx on public.tasks (business_id, status, due_at);

-- 10. INVOICES (INR + optional GST fields)
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  invoice_number text not null,
  issue_date date not null default current_date,
  due_date date not null default (current_date + interval '15 days')::date,
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(14, 2) not null default 0 check (subtotal >= 0),
  gst_enabled boolean not null default false,
  gst_type text not null default 'intra_state' check (gst_type in ('intra_state', 'inter_state')),
  seller_gstin text,
  buyer_gstin text,
  cgst_amount numeric(14, 2) not null default 0 check (cgst_amount >= 0),
  sgst_amount numeric(14, 2) not null default 0 check (sgst_amount >= 0),
  igst_amount numeric(14, 2) not null default 0 check (igst_amount >= 0),
  total_amount numeric(14, 2) not null default 0 check (total_amount >= 0),
  status text not null default 'pending' check (status in ('draft', 'pending', 'paid', 'failed', 'refunded')),
  attachment_path text,
  attachment_name text,
  razorpay_order_id text,
  razorpay_payment_id text,
  notes text,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, invoice_number)
);

create index if not exists invoices_business_idx on public.invoices (business_id, created_at desc);

-- 11. TRANSACTIONS (payment ledger + webhook idempotency)
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  invoice_id uuid references public.invoices(id) on delete set null,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  kind text not null default 'invoice' check (kind in ('invoice', 'subscription', 'manual')),
  amount numeric(14, 2) not null check (amount >= 0),
  currency text not null default 'INR',
  status text not null default 'pending' check (status in ('paid', 'pending', 'failed', 'refunded')),
  method text,
  description text,
  razorpay_order_id text,
  razorpay_payment_id text,
  razorpay_event_id text unique,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists transactions_business_idx on public.transactions (business_id, recorded_at desc);

-- 12. AUDIT LOGS (immutable append-only activity log)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_id uuid references public.users(id) on delete set null,
  actor_name text,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_business_idx on public.audit_logs (business_id, created_at desc);

-- ============================================================================
-- Seed ONLY system catalog: 3 plans + 3 default roles (no demo business data)
-- ============================================================================

insert into public.plans (slug, name, tagline, price_inr_monthly, max_users, max_contacts, features, sort_order)
values
  (
    'free',
    'Free',
    'For solo operators getting organized',
    0,
    2,
    50,
    '{"basic_dashboard": true, "tasks": false, "invoices": false, "analytics": false, "custom_permissions": false}'::jsonb,
    1
  ),
  (
    'starter',
    'Starter',
    'For small service teams managing clients',
    999,
    5,
    1000,
    '{"basic_dashboard": true, "tasks": true, "invoices": true, "analytics": false, "custom_permissions": false}'::jsonb,
    2
  ),
  (
    'business',
    'Business',
    'For growing firms needing analytics & control',
    2499,
    null,
    null,
    '{"basic_dashboard": true, "tasks": true, "invoices": true, "analytics": true, "custom_permissions": true}'::jsonb,
    3
  )
on conflict (slug) do nothing;

insert into public.roles (business_id, name, description, permissions, is_system)
select
  null,
  r.name,
  r.description,
  r.permissions::jsonb,
  true
from (
  values
    (
      'Owner',
      'Full access to workspace settings, team, billing, invoices, and records',
      '{"crm_read": true, "crm_write": true, "tasks_read": true, "tasks_write": true, "team_read": true, "team_manage": true, "invoices_read": true, "invoices_write": true, "analytics_read": true, "billing_manage": true, "audit_read": true, "exports_download": true}'
    ),
    (
      'Manager',
      'Manages leads, tasks, invoices, exports, and views team analytics',
      '{"crm_read": true, "crm_write": true, "tasks_read": true, "tasks_write": true, "team_read": true, "team_manage": false, "invoices_read": true, "invoices_write": true, "analytics_read": true, "billing_manage": false, "audit_read": true, "exports_download": true}'
    ),
    (
      'Staff',
      'Day-to-day CRM updates, assigned tasks, and viewing invoices',
      '{"crm_read": true, "crm_write": true, "tasks_read": true, "tasks_write": true, "team_read": true, "team_manage": false, "invoices_read": true, "invoices_write": false, "analytics_read": false, "billing_manage": false, "audit_read": false, "exports_download": false}'
    )
) as r(name, description, permissions)
where not exists (
  select 1 from public.roles existing
  where existing.business_id is null and lower(existing.name) = lower(r.name)
);

-- ============================================================================
-- SECURITY DEFINER helper functions for Row-Level Security (RLS)
-- ============================================================================

create or replace function public.current_user_business_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select business_id
  from public.users
  where id = auth.uid() and status = 'active'
  limit 1;
$$;

create or replace function public.current_user_has_permission(perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select (r.permissions ->> perm)::boolean
    from public.users u
    join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and u.status = 'active'
    limit 1
  ), false);
$$;

-- ============================================================================
-- Enable Row-Level Security on ALL tables
-- ============================================================================

alter table public.plans enable row level security;
alter table public.businesses enable row level security;
alter table public.roles enable row level security;
alter table public.users enable row level security;
alter table public.team_invites enable row level security;
alter table public.subscriptions enable row level security;
alter table public.contacts enable row level security;
alter table public.interactions enable row level security;
alter table public.tasks enable row level security;
alter table public.invoices enable row level security;
alter table public.transactions enable row level security;
alter table public.audit_logs enable row level security;

-- Plans: readable by all authenticated users
drop policy if exists "plans_read_authenticated" on public.plans;
create policy "plans_read_authenticated" on public.plans
  for select to authenticated using (true);

-- Businesses: users see and Owners update only their own business
drop policy if exists "businesses_select_own" on public.businesses;
create policy "businesses_select_own" on public.businesses
  for select to authenticated using (id = public.current_user_business_id());

drop policy if exists "businesses_update_owner" on public.businesses;
create policy "businesses_update_owner" on public.businesses
  for update to authenticated
  using (id = public.current_user_business_id() and public.current_user_has_permission('billing_manage'))
  with check (id = public.current_user_business_id());

-- Roles: system roles + own business custom roles
drop policy if exists "roles_select_accessible" on public.roles;
create policy "roles_select_accessible" on public.roles
  for select to authenticated
  using (business_id is null or business_id = public.current_user_business_id());

drop policy if exists "roles_manage_own" on public.roles;
create policy "roles_manage_own" on public.roles
  for all to authenticated
  using (business_id = public.current_user_business_id() and public.current_user_has_permission('team_manage'))
  with check (business_id = public.current_user_business_id() and public.current_user_has_permission('team_manage'));

-- Users: scoped to own business
drop policy if exists "users_select_business" on public.users;
create policy "users_select_business" on public.users
  for select to authenticated using (business_id = public.current_user_business_id());

drop policy if exists "users_update_self_or_manager" on public.users;
create policy "users_update_self_or_manager" on public.users
  for update to authenticated
  using (
    id = auth.uid()
    or (business_id = public.current_user_business_id() and public.current_user_has_permission('team_manage'))
  )
  with check (business_id = public.current_user_business_id());

-- Guard triggers blocking privilege escalation and plan tampering from direct client queries
create or replace function public.prevent_user_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    if new.business_id is distinct from old.business_id then
      raise exception 'Changing business membership is not permitted.';
    end if;
    if new.is_platform_admin is distinct from old.is_platform_admin then
      raise exception 'Changing platform admin status is not permitted.';
    end if;
    if (new.role_id is distinct from old.role_id or new.status is distinct from old.status)
       and not public.current_user_has_permission('team_manage') then
      raise exception 'Only workspace managers can change member roles or status.';
    end if;
    if new.role_id is distinct from old.role_id then
      if not exists (
        select 1 from public.roles r
        where r.id = new.role_id
          and (r.business_id is null or r.business_id = old.business_id)
      ) then
        raise exception 'Selected role does not belong to this workspace.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_user_privilege_escalation on public.users;
create trigger trg_prevent_user_privilege_escalation
  before update on public.users
  for each row execute function public.prevent_user_privilege_escalation();

create or replace function public.prevent_business_plan_tampering()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    if new.id is distinct from old.id then
      raise exception 'Changing business identifier is not permitted.';
    end if;
    if new.plan_id is distinct from old.plan_id then
      raise exception 'Subscription plans can only be changed through verified billing.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_business_plan_tampering on public.businesses;
create trigger trg_prevent_business_plan_tampering
  before update on public.businesses
  for each row execute function public.prevent_business_plan_tampering();

-- Team invites
drop policy if exists "team_invites_select_business" on public.team_invites;
create policy "team_invites_select_business" on public.team_invites
  for select to authenticated using (business_id = public.current_user_business_id());

drop policy if exists "team_invites_manage_business" on public.team_invites;
create policy "team_invites_manage_business" on public.team_invites
  for all to authenticated
  using (business_id = public.current_user_business_id() and public.current_user_has_permission('team_manage'))
  with check (business_id = public.current_user_business_id() and public.current_user_has_permission('team_manage'));

-- Subscriptions
drop policy if exists "subscriptions_select_business" on public.subscriptions;
create policy "subscriptions_select_business" on public.subscriptions
  for select to authenticated using (business_id = public.current_user_business_id());

-- Contacts
drop policy if exists "contacts_select_business" on public.contacts;
create policy "contacts_select_business" on public.contacts
  for select to authenticated using (business_id = public.current_user_business_id());

drop policy if exists "contacts_write_business" on public.contacts;
create policy "contacts_write_business" on public.contacts
  for all to authenticated
  using (business_id = public.current_user_business_id() and public.current_user_has_permission('crm_write'))
  with check (business_id = public.current_user_business_id() and public.current_user_has_permission('crm_write'));

-- Interactions
drop policy if exists "interactions_select_business" on public.interactions;
create policy "interactions_select_business" on public.interactions
  for select to authenticated using (business_id = public.current_user_business_id());

drop policy if exists "interactions_insert_business" on public.interactions;
create policy "interactions_insert_business" on public.interactions
  for insert to authenticated
  with check (business_id = public.current_user_business_id() and public.current_user_has_permission('crm_write'));

-- Tasks
drop policy if exists "tasks_select_business" on public.tasks;
create policy "tasks_select_business" on public.tasks
  for select to authenticated using (business_id = public.current_user_business_id());

drop policy if exists "tasks_write_business" on public.tasks;
create policy "tasks_write_business" on public.tasks
  for all to authenticated
  using (business_id = public.current_user_business_id() and public.current_user_has_permission('tasks_write'))
  with check (business_id = public.current_user_business_id() and public.current_user_has_permission('tasks_write'));

-- Invoices
drop policy if exists "invoices_select_business" on public.invoices;
create policy "invoices_select_business" on public.invoices
  for select to authenticated using (business_id = public.current_user_business_id());

drop policy if exists "invoices_write_business" on public.invoices;
create policy "invoices_write_business" on public.invoices
  for all to authenticated
  using (business_id = public.current_user_business_id() and public.current_user_has_permission('invoices_write'))
  with check (business_id = public.current_user_business_id() and public.current_user_has_permission('invoices_write'));

-- Transactions (read-only for business members; writes performed by verified server/webhook)
drop policy if exists "transactions_select_business" on public.transactions;
create policy "transactions_select_business" on public.transactions
  for select to authenticated using (business_id = public.current_user_business_id());

-- Audit logs (read-only for members with audit_read; append via server service role)
drop policy if exists "audit_logs_select_business" on public.audit_logs;
create policy "audit_logs_select_business" on public.audit_logs
  for select to authenticated
  using (business_id = public.current_user_business_id() and public.current_user_has_permission('audit_read'));

-- ============================================================================
-- Private Storage Bucket for invoice documents & receipts
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ordo-documents',
  'ordo-documents',
  false,
  10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "ordo_docs_select_own" on storage.objects;
create policy "ordo_docs_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ordo-documents'
    and (storage.foldername(name))[1] = public.current_user_business_id()::text
  );

drop policy if exists "ordo_docs_insert_own" on storage.objects;
create policy "ordo_docs_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ordo-documents'
    and (storage.foldername(name))[1] = public.current_user_business_id()::text
  );

drop policy if exists "ordo_docs_update_own" on storage.objects;
create policy "ordo_docs_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ordo-documents'
    and (storage.foldername(name))[1] = public.current_user_business_id()::text
  )
  with check (
    bucket_id = 'ordo-documents'
    and (storage.foldername(name))[1] = public.current_user_business_id()::text
  );

drop policy if exists "ordo_docs_delete_own" on storage.objects;
create policy "ordo_docs_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ordo-documents'
    and (storage.foldername(name))[1] = public.current_user_business_id()::text
  );
