import type { ExecutionContext } from 'hono';
import { apiApp } from '../server/api.ts';
import type { AppBindings } from '../server/lib/env.ts';

export default {
  async fetch(
    request: Request,
    env: AppBindings,
    ctx: ExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);

    // Handle all /api/* routes (including /api/webhooks/razorpay) via shared Hono API
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return apiApp.fetch(request, env, ctx);
    }

    // Serve built SPA static assets with single-page-application fallback
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
