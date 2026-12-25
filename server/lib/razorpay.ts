import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import {
  RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET,
  RAZORPAY_WEBHOOK_SECRET,
  isRazorpayConfigured,
  isWebhookSecretConfigured,
} from './supabaseAdmin.ts';

let instance: Razorpay | null = null;

export function getRazorpay(): Razorpay {
  if (!isRazorpayConfigured) {
    throw new Error('Razorpay test keys are not configured on the server.');
  }
  if (!instance) {
    instance = new Razorpay({
      key_id: RAZORPAY_KEY_ID,
      key_secret: RAZORPAY_KEY_SECRET,
    });
  }
  return instance;
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined
): boolean {
  if (!isWebhookSecretConfigured || !signatureHeader) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', RAZORPAY_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signatureHeader, 'utf8');

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
