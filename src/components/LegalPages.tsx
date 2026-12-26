import { ArrowLeft, Mail, MapPin, Phone, ShieldCheck } from 'lucide-react';
import { CosmicGlowCurves, OrdoLogo } from './OrdoLogo.tsx';
import { secondaryButtonClass } from './ui.tsx';

export type LegalPageKey = 'privacy' | 'terms' | 'refund' | 'contact';

const LEGAL_NAV: Array<{ id: LegalPageKey; label: string; path: string }> = [
  { id: 'privacy', label: 'Privacy Policy', path: '/privacy' },
  { id: 'terms', label: 'Terms of Service', path: '/terms' },
  { id: 'refund', label: 'Refund Policy', path: '/refund' },
  { id: 'contact', label: 'Contact', path: '/contact' },
];

export function LegalPage({
  page,
  onNavigatePage,
  onBack,
  backLabel = 'Back to ORDO',
}: {
  page: LegalPageKey;
  onNavigatePage: (next: LegalPageKey) => void;
  onBack: () => void;
  backLabel?: string;
}) {
  return (
    <div className="ledger-canvas relative min-h-screen overflow-x-clip flex flex-col text-white">
      <CosmicGlowCurves />
      <header className="relative z-10 border-b border-[#2A2F6B] bg-[#05061A]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center focus:outline-none whitespace-nowrap shrink-0"
            aria-label="Return to ORDO"
          >
            <OrdoLogo size="md" />
          </button>
          <button type="button" onClick={onBack} className={secondaryButtonClass}>
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          {LEGAL_NAV.map((item) => {
            const active = item.id === page;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigatePage(item.id)}
                className={`rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap transition-all ${
                  active
                    ? 'ordo-gradient-bg text-white shadow-[0_6px_20px_-6px_rgba(139,61,255,0.6)]'
                    : 'border border-[#2A2F6B] bg-[#11143A]/80 text-[#B4B8D9] hover:border-[#38D5FF]/60 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <article className="rounded-[14px] border border-[#2A2F6B] bg-[#11143A]/95 p-6 sm:p-9 space-y-6">
          <div className="rounded-[10px] border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-100">
            <span className="font-semibold">Draft for review:</span> Replace the bracketed{' '}
            <span className="font-mono">[PLACEHOLDER]</span> details below with your verified business
            and legal information before publishing publicly.
          </div>

          {page === 'privacy' && <PrivacyContent />}
          {page === 'terms' && <TermsContent />}
          {page === 'refund' && <RefundContent />}
          {page === 'contact' && <ContactContent />}
        </article>
      </main>

      <footer className="relative z-10 border-t border-[#2A2F6B] py-5">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 text-xs text-[#B4B8D9]">
          <span>[PLACEHOLDER: Your Legal Business Name] · ORDO</span>
          <span>Last updated: [PLACEHOLDER: Month DD, YYYY]</span>
        </div>
      </footer>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 border-t border-[var(--border-subtle)] pt-5 first:border-t-0 first:pt-0">
      <h2 className="font-display text-base font-semibold text-[var(--ink)]">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-[var(--ink-muted)]">{children}</div>
    </section>
  );
}

function PrivacyContent() {
  return (
    <>
      <header className="space-y-1.5">
        <p className="text-xs font-medium text-[var(--accent-text)]">Legal</p>
        <h1 className="font-display text-2xl font-bold text-[var(--ink)]">Privacy Policy</h1>
        <p className="text-xs text-[var(--ink-muted)]">
          Effective date: [PLACEHOLDER: Month DD, YYYY]
        </p>
      </header>

      <Section title="1. Who we are">
        <p>
          Ordo is operated by [PLACEHOLDER: Your Legal Business Name], located at [PLACEHOLDER: Full
          Registered Office Address, City, State, PIN, India]. This policy explains how we collect,
          store, and protect personal and business data when you use our workspace.
        </p>
      </Section>

      <Section title="2. Information we collect">
        <p>
          Account details such as your name, email address, and phone number when you register or
          accept a team invite.
        </p>
        <p>
          Business records you enter inside your workspace, including customer contacts, tasks,
          invoices, GST numbers, uploaded logos, receipts, and payment ledger entries.
        </p>
        <p>
          Basic security and audit records (for example, when an invoice is created, a role changes,
          or a spreadsheet report is downloaded).
        </p>
      </Section>

      <Section title="3. How we keep businesses separated">
        <p>
          Each business workspace is logically isolated. Authenticated access controls and
          row-level database policies ensure one business cannot view or edit another business&apos;s
          contacts, tasks, invoices, files, or audit records.
        </p>
      </Section>

      <Section title="4. Service providers we rely on">
        <p>
          We use [PLACEHOLDER: Supabase] for authentication, database storage, and private file
          storage; [PLACEHOLDER: Cloudflare] to host the web app and API; and [PLACEHOLDER: Razorpay]
          when online payments are enabled. We do not sell your personal or customer data.
        </p>
      </Section>

      <Section title="5. Your choices and data deletion">
        <p>
          You may export your contacts and payment history as CSV or Excel files at any time. To
          request correction or permanent deletion of your account data, email{' '}
          <span className="font-medium text-[var(--ink)]">[PLACEHOLDER: privacy@yourdomain.com]</span>.
        </p>
      </Section>
    </>
  );
}

function TermsContent() {
  return (
    <>
      <header className="space-y-1.5">
        <p className="text-xs font-medium text-[var(--accent-text)]">Legal</p>
        <h1 className="font-display text-2xl font-bold text-[var(--ink)]">Terms of Service</h1>
        <p className="text-xs text-[var(--ink-muted)]">
          Effective date: [PLACEHOLDER: Month DD, YYYY]
        </p>
      </header>

      <Section title="1. Acceptance of these terms">
        <p>
          By creating an account or accessing Ordo, you agree to these Terms of Service on behalf of
          yourself and [PLACEHOLDER: your business or organization].
        </p>
      </Section>

      <Section title="2. Workspace accounts and security">
        <p>
          You are responsible for keeping your sign-in credentials secure and managing who holds
          Owner, Manager, or Staff access in your workspace. Notify us promptly at{' '}
          <span className="font-medium text-[var(--ink)]">[PLACEHOLDER: support@yourdomain.com]</span>{' '}
          if you suspect unauthorized access.
        </p>
      </Section>

      <Section title="3. Plans, usage limits, and billing">
        <p>
          Workspace plans include seat and contact limits described on the Billing page. Paid
          subscriptions are billed in INR via [PLACEHOLDER: Razorpay] once live billing is active.
          We reserve the right to update plan pricing with [PLACEHOLDER: 30 days] advance notice.
        </p>
      </Section>

      <Section title="4. Your content and tax accuracy">
        <p>
          You retain full ownership of all contacts, invoices, logos, and documents uploaded to Ordo.
          Ordo helps calculate optional GST breakdowns, but you remain responsible for verifying tax
          rates, HSN/SAC codes, and GST filings with your accountant.
        </p>
      </Section>

      <Section title="5. Governing law">
        <p>
          These terms are governed by the laws of India. Any disputes will be subject to the courts
          of [PLACEHOLDER: City, State, India].
        </p>
      </Section>
    </>
  );
}

function RefundContent() {
  return (
    <>
      <header className="space-y-1.5">
        <p className="text-xs font-medium text-[var(--accent-text)]">Legal</p>
        <h1 className="font-display text-2xl font-bold text-[var(--ink)]">
          Refund &amp; Cancellation Policy
        </h1>
        <p className="text-xs text-[var(--ink-muted)]">
          Effective date: [PLACEHOLDER: Month DD, YYYY]
        </p>
      </header>

      <Section title="1. Cancelling a subscription">
        <p>
          Workspace Owners can cancel a paid Ordo plan at any time from the Billing page. Access
          continues through the end of the current billing period, after which the workspace moves
          to the Free plan with existing data preserved subject to plan view limits.
        </p>
      </Section>

      <Section title="2. Refund eligibility">
        <p>
          [PLACEHOLDER: Specify your refund window — for example: &quot;If you are charged in error
          or request a refund within 7 days of your initial paid subscription, contact us for a full
          refund.&quot;]
        </p>
        <p>
          Duplicate charges or failed transactions where money was debited from your bank account
          are refunded automatically by your payment provider or Razorpay within [PLACEHOLDER: 5–7
          business days].
        </p>
      </Section>

      <Section title="3. Client invoice payments">
        <p>
          Payments collected for invoices you issue to your own clients are governed by your
          business&apos;s own refund terms with those clients. Ordo records verified refund events
          automatically in your payment history.
        </p>
      </Section>

      <Section title="4. How to request support">
        <p>
          Email{' '}
          <span className="font-medium text-[var(--ink)]">[PLACEHOLDER: billing@yourdomain.com]</span>{' '}
          with your business name, registered email, and payment reference ID.
        </p>
      </Section>
    </>
  );
}

function ContactContent() {
  return (
    <>
      <header className="space-y-1.5">
        <p className="text-xs font-medium text-[var(--accent-text)]">Support</p>
        <h1 className="font-display text-2xl font-bold text-[var(--ink)]">Contact Us</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Questions about your workspace, billing, or privacy? Reach out using the details below.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-text)]">
            <Mail className="h-4 w-4" />
            <span>Email support</span>
          </div>
          <p className="text-sm font-medium text-[var(--ink)]">
            [PLACEHOLDER: support@yourdomain.com]
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            Typical reply within [PLACEHOLDER: 1 business day].
          </p>
        </div>

        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-text)]">
            <Phone className="h-4 w-4" />
            <span>Phone / WhatsApp</span>
          </div>
          <p className="text-sm font-medium text-[var(--ink)]">[PLACEHOLDER: +91 XXXXX XXXXX]</p>
          <p className="text-xs text-[var(--ink-muted)]">
            [PLACEHOLDER: Monday to Friday, 10:00 AM – 6:00 PM IST]
          </p>
        </div>

        <div className="rounded-md border border-[var(--border)] bg-[var(--surface-sunken)] p-4 space-y-1.5 sm:col-span-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-text)]">
            <MapPin className="h-4 w-4" />
            <span>Registered business address</span>
          </div>
          <p className="text-sm font-medium text-[var(--ink)]">
            [PLACEHOLDER: Your Legal Business Name]
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            [PLACEHOLDER: Street Address, Area, City, State, PIN Code, India]
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2.5 border-t border-[var(--border-subtle)] pt-5 text-xs text-[var(--ink-muted)]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
        <p>
          For security issues or data privacy requests, please write to{' '}
          <span className="font-medium text-[var(--ink)]">[PLACEHOLDER: privacy@yourdomain.com]</span>{' '}
          from your registered workspace email so we can verify ownership quickly.
        </p>
      </div>
    </>
  );
}
