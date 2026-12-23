import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import type { IncomingMessage } from 'node:http';

/**
 * Server-side variables the AI handlers read. Copied into `process.env` for the
 * dev server only.
 *
 * None of these may ever be given a `VITE_` prefix or passed to `define`: Vite
 * inlines those into the browser bundle, which would ship the key to every
 * visitor (Constitution III).
 */
const AI_ENV_KEYS = [
  'GEMINI_API_KEY',
  'GEMINI_MODEL_FAST',
  'GEMINI_MODEL_VISION',
  'GEMINI_MODEL_CHEAP',
  'AI_DAILY_CALL_BUDGET',
  'AI_RATE_LIMIT_PER_MIN',
  'AI_UPSTREAM_COOLDOWN_MIN',
] as const;

/** Route names are file names — keep anything path-like out of the lookup. */
const ROUTE_NAME = /^[a-z0-9-]+$/;

/**
 * Serves `/api/ai/*` from the same handler modules Vercel will run, so
 * `npm run dev` stays the single command and the Vercel CLI is not a dependency.
 *
 * Registered directly inside `configureServer` (not via a returned post-hook) so
 * it is installed *ahead* of Vite's proxy middleware: `/api/ai/*` is handled
 * here, while `/api/projects*` still proxies to Express on :3001.
 */
export function aiDevServer(): Plugin {
  const routesDir = path.resolve(__dirname, '../api/ai');

  return {
    name: 'tileflow-ai-dev',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '';
        if (!rawUrl.startsWith('/api/ai/')) return next();

        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(body));
        };

        try {
          const { pathname } = new URL(rawUrl, 'http://localhost');
          const name = pathname.slice('/api/ai/'.length);
          if (!ROUTE_NAME.test(name)) return send(404, { error: 'Not found' });

          const file = path.join(routesDir, `${name}.ts`);
          // Belt and braces: the regex already excludes separators and dots.
          if (!file.startsWith(routesDir + path.sep) || !fs.existsSync(file)) {
            return send(404, { error: 'Not found' });
          }

          // ssrLoadModule re-evaluates on change, so editing a handler is
          // reflected on the next request with no restart.
          const mod = await server.ssrLoadModule(file);
          const method = (req.method ?? 'GET').toUpperCase();
          const handler = mod[method];

          if (typeof handler !== 'function') {
            const allowed = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter(
              (m) => typeof mod[m] === 'function'
            );
            res.setHeader('Allow', allowed.join(', '));
            return send(405, { error: `Method ${method} not allowed.`, code: 'bad_request' });
          }

          const response: Response = await handler(toWebRequest(req, rawUrl));

          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));

          if (!response.body) return res.end();
          // Piped, never buffered — 004 streams its brief through here.
          await pipeline(Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>), res);
        } catch (err) {
          server.config.logger.error(`[ai-dev] ${String(err)}`);
          // A failed stream may already have sent text or closed the socket.
          if (res.destroyed || res.headersSent) return;
          send(500, { error: 'Internal server error', code: 'internal' });
        }
      });
    },
  };
}

/**
 * 018 D11 — writes `sw.js` from `src/offline/sw.template.js`, with every file of
 * this build to precache (the layout worker and the lazy 3D chunk included) and
 * a version that changes whenever a file does. No dependency: the rules the
 * worker follows matter more than tooling, and they fit on one screen.
 */
export function tileflowServiceWorker(): Plugin {
  const template = path.resolve(__dirname, 'src/offline/sw.template.js');
  const publicDir = path.resolve(__dirname, 'public');
  return {
    name: 'tileflow-sw',
    apply: 'build',
    // After Vite's HTML plugin has emitted index.html into the bundle.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const walk = (dir: string): string[] =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
          d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]
        );
      const publicFiles = fs.existsSync(publicDir) ? walk(publicDir) : [];
      const hash = createHash('sha256');
      // The version follows every byte shipped, so any change installs a new worker.
      for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      for (const f of publicFiles.sort()) hash.update(f).update(fs.readFileSync(f));
      const files = [
        ...Object.keys(bundle),
        ...publicFiles.map((f) => path.relative(publicDir, f).split(path.sep).join('/')),
      ]
        .filter((f) => f !== 'sw.js' && !f.endsWith('.map'))
        .map((f) => `/${f}`);
      // '/index.html' is the offline answer to every navigation: always listed.
      const precache = ['/', ...[...new Set([...files, '/index.html'])].sort()];
      const version = hash.digest('hex').slice(0, 12);
      const page = bundle['index.html'];
      if (page?.type === 'asset') page.source = finishPage(String(page.source), version);
      const source = fs
        .readFileSync(template, 'utf8')
        .replace('self.__VERSION__', JSON.stringify(version))
        .replace('self.__PRECACHE__', JSON.stringify(precache));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/**
 * 036 — the built page says which version it is, so a tab can tell a newer one is
 * installed; and the app's stylesheet moves from the head, where it would hold
 * back the first paint, to after the "Loading…" that must not wait for it.
 */
export function finishPage(html: string, version: string): string {
  const sheets: string[] = [];
  const page = html
    .replace(/\n?[ \t]*<link rel="stylesheet"[^>]*href="\/assets\/[^>]*>/g, (tag) => (sheets.push(tag.trim()), ''))
    .replace('<meta name="tileflow-build" content="" />', `<meta name="tileflow-build" content="${version}" />`)
    .replace('<div id="root"></div>', `${sheets.join('\n    ')}\n    <div id="root"></div>`);
  if (!page.includes(`content="${version}"`) || sheets.length === 0) throw new Error('index.html is not as finishPage() expects it');
  return page;
}

/** Connect `IncomingMessage` → Web `Request`, the shape the handlers take. */
function toWebRequest(req: IncomingMessage, rawUrl: string): Request {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else if (value != null) headers.set(key, value);
  }

  const method = (req.method ?? 'GET').toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const url = `http://${req.headers.host ?? 'localhost:5173'}${rawUrl}`;

  return new Request(url, {
    method,
    headers,
    body: hasBody ? (Readable.toWeb(req) as ReadableStream<Uint8Array>) : undefined,
    // Required by undici whenever the body is a stream.
    ...(hasBody ? { duplex: 'half' } : {}),
  } as RequestInit);
}

export default defineConfig(({ mode }) => {
  const repoRoot = path.resolve(__dirname, '..');

  // Vite reads env files from its own root (client/) into `import.meta.env`, and
  // never into `process.env`. The handlers read `process.env`, and the key lives
  // at the repo root — so without this the routes report "unconfigured" no
  // matter what `.env.local` contains. '' as the prefix loads every variable,
  // not just VITE_ ones; only the allow-list above is copied across.
  const env = loadEnv(mode, repoRoot, '');
  for (const key of AI_ENV_KEYS) {
    if (env[key] && !process.env[key]) process.env[key] = env[key];
  }

  return {
    plugins: [react(), aiDevServer(), tileflowServiceWorker()],
    resolve: {
      alias: {
        '@tileflow/geometry': path.resolve(__dirname, '../packages/geometry/src/index.ts'),
      },
    },
    worker: {
      format: 'es',
    },
    server: {
      port: 5173,
      proxy: {
        // Everything but /api/ai/* (served above) goes to Express. 022: the target
        // can be moved for a second dev stack; no VITE_ prefix, so it never
        // reaches the bundle.
        '/api': {
          target: process.env.TILEFLOW_API_TARGET || 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
  };
});
