import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import {
  generateTutorReply,
  SlidingWindowRateLimiter,
  TutorServiceError,
  validateTutorRequest,
} from './server/tutorService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const tutorRateLimiter = new SlidingWindowRateLimiter(25, 60_000);

function getClientRateKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'local';
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/tutor', async (req: Request, res: Response) => {
    const rate = tutorRateLimiter.consume(getClientRateKey(req));
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: `Too many AI Tutor requests. Please wait ${rate.retryAfterSec}s and try again.`,
      });
      return;
    }

    try {
      const { payload, game, level } = validateTutorRequest(req.body);
      const { reply, model } = await generateTutorReply(payload, game, level);
      res.json({
        ok: true,
        reply,
        mode: payload.mode,
        model,
      });
    } catch (err) {
      if (err instanceof TutorServiceError) {
        res.status(err.status).json({
          ok: false,
          code: err.code,
          error: err.message,
        });
        return;
      }
      console.error('Unexpected /api/tutor error:', err);
      res.status(500).json({
        ok: false,
        code: 'INTERNAL_ERROR',
        error: 'Internal server error while contacting AI Coding Tutor.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (err) {
      if (fs.existsSync(distDir)) {
        app.use(express.static(distDir));
        app.use((_req: Request, res: Response) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
      } else {
        throw err;
      }
    }
  } else {
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

const app = await createApp();
app.listen(PORT, '0.0.0.0', () => {
  console.log(`CODEQUEST server listening on http://0.0.0.0:${PORT}`);
});
