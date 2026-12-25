import { EMAIL_FROM, RESEND_API_KEY, isEmailConfigured } from './supabaseAdmin.ts';

export async function sendEmailNotification(params: {
  to: string;
  subject: string;
  text: string;
}): Promise<'sent' | 'skipped_unconfigured' | 'failed'> {
  if (!isEmailConfigured) {
    return 'skipped_unconfigured';
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: [params.to],
        subject: params.subject,
        text: params.text,
      }),
    });
    if (!response.ok) {
      return 'failed';
    }
    return 'sent';
  } catch {
    return 'failed';
  }
}
