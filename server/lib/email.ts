import { resolveEnv, type AppBindings } from './env.ts';

export async function sendEmailNotification(
  bindings: AppBindings,
  params: {
    to: string;
    subject: string;
    text: string;
  }
): Promise<'sent' | 'skipped_unconfigured' | 'failed'> {
  const env = resolveEnv(bindings);
  if (!env.isEmailConfigured) {
    return 'skipped_unconfigured';
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.emailFrom,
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
