export type ModuleTab =
  | 'dashboard'
  | 'crm'
  | 'tasks'
  | 'team'
  | 'analytics'
  | 'transactions'
  | 'billing'
  | 'settings';

export type ContactType = 'lead' | 'customer';
export type ContactStage = 'new' | 'contacted' | 'qualified' | 'proposal' | 'won' | 'lost';
export type InteractionChannel = 'call' | 'email' | 'meeting' | 'note' | 'status_change';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'done';

export type InvoiceStatus = 'draft' | 'pending' | 'paid' | 'failed' | 'refunded';
export type GstType = 'intra_state' | 'inter_state';
export type TransactionStatus = 'paid' | 'pending' | 'failed' | 'refunded';
export type PlanSlug = 'free' | 'starter' | 'business';

export interface RolePermissions {
  crm_read: boolean;
  crm_write: boolean;
  tasks_read: boolean;
  tasks_write: boolean;
  team_read: boolean;
  team_manage: boolean;
  invoices_read: boolean;
  invoices_write: boolean;
  analytics_read: boolean;
  billing_manage: boolean;
  audit_read: boolean;
  exports_download: boolean;
}

export interface PlanFeatures {
  basic_dashboard: boolean;
  tasks: boolean;
  invoices: boolean;
  analytics: boolean;
  custom_permissions: boolean;
}

export interface Plan {
  id: string;
  slug: PlanSlug;
  name: string;
  tagline: string;
  price_inr_monthly: number;
  razorpay_plan_id: string | null;
  max_users: number | null;
  max_contacts: number | null;
  features: PlanFeatures;
  is_active: boolean;
  sort_order: number;
}

export interface Business {
  id: string;
  name: string;
  gstin: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  currency: string;
  logo_path: string | null;
  logo_url?: string | null;
  invoice_prefix?: string;
  invoice_include_year?: boolean;
  invoice_next_number?: number;
  plan_id: string | null;
  created_at: string;
}

export interface Role {
  id: string;
  business_id: string | null;
  name: string;
  description: string;
  permissions: RolePermissions;
  is_system: boolean;
}

export interface WorkspaceUser {
  id: string;
  business_id: string;
  role_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  status: 'active' | 'invited' | 'disabled';
  is_platform_admin: boolean;
  created_at: string;
  role?: Role;
}

export interface TeamInvite {
  id: string;
  business_id: string;
  email: string;
  role_id: string;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
  role?: Role;
}

export interface Contact {
  id: string;
  business_id: string;
  type: ContactType;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  gstin: string | null;
  stage: ContactStage;
  deal_value: number;
  owner_id: string | null;
  notes: string | null;
  source: string | null;
  created_at: string;
  updated_at: string;
}

export interface Interaction {
  id: string;
  business_id: string;
  contact_id: string;
  author_id: string | null;
  channel: InteractionChannel;
  summary: string;
  occurred_at: string;
  author_name?: string;
}

export interface Task {
  id: string;
  business_id: string;
  contact_id: string | null;
  assignee_id: string | null;
  created_by: string | null;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  due_at: string | null;
  remind_in_app: boolean;
  remind_email: boolean;
  reminded_at: string | null;
  email_reminder_status: 'none' | 'pending' | 'sent' | 'skipped_unconfigured' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface InvoiceItem {
  description: string;
  hsn_sac?: string;
  quantity: number;
  unit_price: number;
  gst_rate: number;
}

export interface Invoice {
  id: string;
  business_id: string;
  contact_id: string | null;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  items: InvoiceItem[];
  subtotal: number;
  gst_enabled: boolean;
  gst_type: GstType;
  seller_gstin: string | null;
  buyer_gstin: string | null;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  status: InvoiceStatus;
  attachment_path: string | null;
  attachment_name: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface Transaction {
  id: string;
  business_id: string;
  invoice_id: string | null;
  subscription_id: string | null;
  kind: 'invoice' | 'subscription' | 'manual';
  amount: number;
  currency: string;
  status: TransactionStatus;
  method: string | null;
  description: string | null;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  recorded_at: string;
}

export interface Subscription {
  id: string;
  business_id: string;
  plan_id: string;
  status: 'active' | 'pending' | 'cancelled' | 'halted' | 'completed';
  razorpay_subscription_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  created_at: string;
  plan?: Plan;
}

export interface AuditLog {
  id: string;
  business_id: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface WorkspaceBootstrap {
  needsOnboarding: boolean;
  configStatus: {
    supabaseConfigured: boolean;
    razorpayConfigured: boolean;
    emailConfigured: boolean;
  };
  user: WorkspaceUser | null;
  business: Business | null;
  role: Role | null;
  plan: Plan | null;
  subscription: Subscription | null;
  usage: {
    usersCount: number;
    contactsCount: number;
  };
  plans: Plan[];
  isAdmin: boolean;
}

export interface DashboardSummary {
  revenueCollected: number;
  pendingPayments: number;
  newLeads: number;
  tasksDue: number;
  overdueTasks: number;
  totalContacts: number;
  totalInvoices: number;
  recentActivity: AuditLog[];
  upcomingTasks: Task[];
}

export interface AnalyticsData {
  salesTrends: Array<{ month: string; paid: number; pending: number }>;
  stageFunnel: Array<{ stage: string; count: number; value: number }>;
  conversionRate: number;
  avgDealValue: number;
  teamPerformance: Array<{
    userId: string;
    name: string;
    leadsCount: number;
    wonCount: number;
    tasksCompleted: number;
    tasksTotal: number;
  }>;
}

export const PERMISSION_LABELS: Record<keyof RolePermissions, string> = {
  crm_read: 'View CRM & contacts',
  crm_write: 'Create & edit CRM records',
  tasks_read: 'View tasks',
  tasks_write: 'Create & update tasks',
  team_read: 'View team directory',
  team_manage: 'Invite members & manage roles',
  invoices_read: 'View invoices & transactions',
  invoices_write: 'Create invoices & upload receipts',
  analytics_read: 'View analytics reports',
  billing_manage: 'Manage plan & business profile',
  audit_read: 'View audit log',
  exports_download: 'Download CSV / Excel / PDF exports',
};

export const CONTACT_STAGES: ContactStage[] = [
  'new',
  'contacted',
  'qualified',
  'proposal',
  'won',
  'lost',
];

export const STAGE_LABELS: Record<ContactStage, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  proposal: 'Proposal',
  won: 'Won',
  lost: 'Lost',
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent',
};
