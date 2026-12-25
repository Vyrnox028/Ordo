import dotenv from 'dotenv';
dotenv.config();

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

import { apiApp } from './server/api.ts';
import type { AppBindings } from './server/lib/env.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_BRIDGE_BODY_BYTES = 12 * 1024 * 1024;

function readRawRequestBody(req: Request): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.byteLength;
      if (total > MAX_BRIDGE_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      const merged = Buffer.concat(chunks, total);
      resolve(new Uint8Array(merged.buffer, merged.byteOffset, merged.byteLength));
    });

    req.on('error', reject);
  });
}

function getLocalBindings(): AppBindings {
  return {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    ADMIN_EMAIL: process.env.ADMIN_EMAIL,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
  };
}

async function handleApiWithHono(req: Request, res: Response): Promise<void> {
  try {
    const protocol = req.protocol || 'http';
    const host = req.get('host') || `localhost:${PORT}`;
    const targetUrl = `${protocol}://${host}${req.originalUrl}`;

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          headers.append(key, item);
        }
      } else {
        headers.set(key, value);
      }
    }

    const method = req.method.toUpperCase();
    let body: BodyInit | undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      const rawBytes = await readRawRequestBody(req);
      const copy = new Uint8Array(rawBytes.byteLength);
      copy.set(rawBytes);
      body = copy;
    }

    const webRequest = new Request(targetUrl, {
      method,
      headers,
      body,
    });

    const webResponse = await apiApp.fetch(webRequest, getLocalBindings());

    res.status(webResponse.status);
    webResponse.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'transfer-encoding') return;
      res.setHeader(key, value);
    });

    if (webResponse.body === null || webResponse.status === 204 || method === 'HEAD') {
      res.end();
      return;
    }

    const responseBuffer = Buffer.from(await webResponse.arrayBuffer());
    res.send(responseBuffer);
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    console.error('[server] API bridge error', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Route all /api/* requests through the exact same Hono app deployed on Cloudflare Workers
  app.all(['/api', '/api/*'], (req, res) => {
    void handleApiWithHono(req, res);
  });

  if (process.env.NODE_ENV !== 'production') {
    // Serve a WebSocket-free /@vite/client shim so disabled HMR never throws
    // "WebSocket closed without opened." behind the preview proxy.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const idx = url.indexOf('?');
  const p = idx === -1 ? url : url.slice(0, idx);
  const query = idx === -1 ? '' : url.slice(idx + 1);
  return p + '?' + queryToInject + (query ? '&' + query : '');
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ordo server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start Ordo server:', err);
  process.exit(1);
});
