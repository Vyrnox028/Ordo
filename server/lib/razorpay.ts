import { resolveEnv, type AppBindings } from './env.ts';

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return toHex(new Uint8Array(digest));
}

export function randomTokenBase64Url(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function verifyRazorpayWebhookSignature(
  rawBody: Uint8Array,
  signatureHeader: string | undefined,
  webhookSecret: string
): Promise<boolean> {
  if (!webhookSecret || webhookSecret.length <= 5 || !signatureHeader) {
    return false;
  }

  const providedBytes = fromHex(signatureHeader.trim());
  if (!providedBytes || providedBytes.length !== 32) {
    return false;
  }

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const bodyCopy = new Uint8Array(rawBody.byteLength);
  bodyCopy.set(rawBody);
  const signatureBuffer = await crypto.subtle.sign('HMAC', key, bodyCopy.buffer);
  const expectedBytes = new Uint8Array(signatureBuffer);

  if (expectedBytes.length !== providedBytes.length) {
    return false;
  }

  let diff = 0;
  for (let i = 0; i < expectedBytes.length; i++) {
    diff |= expectedBytes[i] ^ providedBytes[i];
  }
  return diff === 0;
}

function getRazorpayAuthHeader(bindings: AppBindings): string {
  const env = resolveEnv(bindings);
  if (!env.isRazorpayConfigured) {
    throw new Error('Razorpay test keys are not configured on the server.');
  }
  return `Basic ${btoa(`${env.razorpayKeyId}:${env.razorpayKeySecret}`)}`;
}

export async function razorpayCreateOrder(
  bindings: AppBindings,
  payload: {
    amount: number;
    currency: string;
    receipt: string;
    notes: Record<string, string>;
  }
): Promise<{ id: string; amount: number; currency: string }> {
  const response = await fetch(`${RAZORPAY_API_BASE}/orders`, {
    method: 'POST',
    headers: {
      Authorization: getRazorpayAuthHeader(bindings),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || typeof data.id !== 'string') {
    throw new Error(
      typeof (data.error as { description?: string } | undefined)?.description === 'string'
        ? (data.error as { description: string }).description
        : `Razorpay order creation failed (${response.status}).`
    );
  }
  return {
    id: data.id,
    amount: Number(data.amount ?? payload.amount),
    currency: String(data.currency ?? payload.currency),
  };
}

export async function razorpayCreateSubscription(
  bindings: AppBindings,
  payload: {
    plan_id: string;
    total_count: number;
    quantity: number;
    customer_notify: 0 | 1;
    notes: Record<string, string>;
  }
): Promise<{ id: string }> {
  const response = await fetch(`${RAZORPAY_API_BASE}/subscriptions`, {
    method: 'POST',
    headers: {
      Authorization: getRazorpayAuthHeader(bindings),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok || typeof data.id !== 'string') {
    throw new Error(
      typeof (data.error as { description?: string } | undefined)?.description === 'string'
        ? (data.error as { description: string }).description
        : `Razorpay subscription creation failed (${response.status}).`
    );
  }
  return { id: data.id };
}

export async function razorpayCancelSubscription(
  bindings: AppBindings,
  subscriptionId: string,
  cancelAtCycleEnd: boolean
): Promise<void> {
  const response = await fetch(
    `${RAZORPAY_API_BASE}/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    {
      method: 'POST',
      headers: {
        Authorization: getRazorpayAuthHeader(bindings),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0 }),
    }
  );
  if (!response.ok) {
    throw new Error(`Razorpay subscription cancellation failed (${response.status}).`);
  }
}
