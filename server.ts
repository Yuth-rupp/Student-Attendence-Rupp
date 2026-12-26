import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';
import {
  buildSafeCsv,
  detectTimetableClashes,
  getPhnomPenhNow,
  parseAndValidateStudentCsv,
  scrubPii,
} from './server/securityUtils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
}

declare module 'express-serve-static-core' {
  interface Request {
    caller?: VerifiedCaller;
  }
}

export type TokenVerifier = (idToken: string) => Promise<VerifiedCaller>;

function loadProjectId(): string {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId ?? '';
  } catch {
    return '';
  }
}

function createDefaultTokenVerifier(): TokenVerifier {
  const projectId = loadProjectId();
  if (getApps().length === 0 && projectId) {
    initializeApp({ projectId });
  }
  return async (idToken: string): Promise<VerifiedCaller> => {
    const decoded = await getAuth().verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: (decoded.email ?? '').toLowerCase(),
      emailVerified: decoded.email_verified === true,
    };
  };
}

export interface CreateAppOptions {
  verifyToken?: TokenVerifier;
  /**
   * Optional server-side role resolver for self-hosted deployments with Firestore Admin IAM.
   * On Starter Tier hosted Firebase projects (no Admin Firestore IAM), Express cannot read
   * /users/{uid}; Firestore rules enforce data access while /api/export/csv acts strictly as
   * a stateless formula-injection sanitizer over caller-supplied rows.
   */
  getUserRole?: (uid: string) => Promise<string | null>;
  bootstrapAdminEmail?: string;
}

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com https://accounts.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https://*.googleusercontent.com https://lh3.googleusercontent.com https://www.google.com",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com wss://*.firebaseio.com wss://*.googleapis.com https://fonts.googleapis.com https://fonts.gstatic.com",
  "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://*.google.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

// Shared security headers for web pages & API responses.
// Intentionally omits X-Frame-Options and CSP frame-ancestors so the AI Studio preview iframe works,
// and uses same-origin-allow-popups so Firebase Google signInWithPopup works across origins.
function applyBaseSecurityHeaders(res: Response, isProd: boolean, isApi: boolean) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  if (isApi) {
    res.setHeader('Cache-Control', 'no-store');
  } else if (isProd) {
    res.setHeader('Content-Security-Policy', PRODUCTION_CSP);
  }
}

export function createApiRouter(options: CreateAppOptions = {}) {
  const router = express.Router();
  const verifyToken = options.verifyToken ?? createDefaultTokenVerifier();
  const getUserRole = options.getUserRole;
  const bootstrapAdminEmail = (
    options.bootstrapAdminEmail ??
    process.env.INITIAL_ADMIN_EMAIL ??
    ''
  )
    .trim()
    .toLowerCase();

  router.use((_req, res, next) => {
    applyBaseSecurityHeaders(res, process.env.NODE_ENV === 'production', true);
    next();
  });

  const standardLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment and try again.' },
  });

  const sensitiveLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit reached for this action. Please try again shortly.' },
  });

  router.use(standardLimiter);

  const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication token is required.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Authentication token is empty.' });
      return;
    }

    try {
      const caller = await verifyToken(token);
      if (!caller.email || !caller.emailVerified) {
        res.status(403).json({ error: 'A verified Google email address is required.' });
        return;
      }
      req.caller = caller;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  };

  // Public health & authoritative Asia/Phnom_Penh server clock
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', timezone: 'Asia/Phnom_Penh' });
  });

  router.get('/time', (_req, res) => {
    res.json(getPhnomPenhNow());
  });

  // Check whether verified caller matches server INITIAL_ADMIN_EMAIL (never exposes the email itself)
  router.get('/bootstrap/status', requireAuth, (req, res) => {
    const callerEmail = req.caller?.email ?? '';
    res.json({
      isBootstrapAdmin: bootstrapAdminEmail.length > 0 && callerEmail === bootstrapAdminEmail,
      serverTime: getPhnomPenhNow(),
    });
  });

  // Parse and validate student CSV upload with preview + row-level error report
  const csvPreviewSchema = z.object({
    csvText: z.string().min(1).max(500_000),
  });

  router.post('/csv/preview', sensitiveLimiter, requireAuth, (req, res) => {
    const parsed = csvPreviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'CSV content is required and must be under 500 KB.' });
      return;
    }
    const report = parseAndValidateStudentCsv(parsed.data.csvText);
    res.json(report);
  });

  // Stateless formula-injection-safe CSV sanitizer over caller-supplied rows (no Firestore query).
  // When getUserRole is configured (self-hosted deployment with Admin Firestore IAM), restricts
  // export strictly to admin/hod/lecturer roles. On Starter Tier projects without server-side
  // Firestore IAM, data read authorization is enforced in firestore.rules before export.
  const exportCsvSchema = z.object({
    filename: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).default('attendance-report'),
    headers: z.array(z.string().min(1).max(60)).min(1).max(30),
    rows: z.array(z.record(z.string(), z.unknown())).max(10_000),
    callerRoleClaim: z.never().optional(), // Reject tampered role claims explicitly
  }).strict();

  router.post('/export/csv', sensitiveLimiter, requireAuth, async (req, res) => {
    // Explicitly reject any attempt to smuggle a role field in request body
    if (req.body && typeof req.body === 'object' && ('role' in req.body || 'isAdmin' in req.body)) {
      res.status(403).json({ error: 'Role claims in request payload are not permitted.' });
      return;
    }
    if (getUserRole) {
      const role = await getUserRole(req.caller!.uid);
      if (!role || !['admin', 'hod', 'lecturer'].includes(role)) {
        res.status(403).json({ error: 'CSV export is restricted to authorized staff (Admin, HoD, Lecturer).' });
        return;
      }
    }
    const parsed = exportCsvSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid CSV export payload.' });
      return;
    }
    const csv = buildSafeCsv(parsed.data.headers, parsed.data.rows);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${parsed.data.filename}.csv"`);
    res.send(csv);
  });

  // Validate timetable clashes across lecturer, room, and class
  const timetableSlotSchema = z.object({
    id: z.string().optional(),
    classId: z.string().min(1),
    lecturerUid: z.string().default(''),
    roomId: z.string().min(1),
    dayOfWeek: z.number().int().min(1).max(7),
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    semesterId: z.string().optional(),
    archived: z.boolean().optional(),
  });

  const clashRequestSchema = z.object({
    candidate: timetableSlotSchema,
    existing: z.array(timetableSlotSchema).max(2000),
  });

  router.post('/timetable/validate-clash', requireAuth, (req, res) => {
    const parsed = clashRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid timetable slot data.' });
      return;
    }
    const clashes = detectTimetableClashes(parsed.data.candidate, parsed.data.existing);
    res.json({ valid: clashes.length === 0, clashes });
  });

  // PII-free client error logging endpoint
  const errorLogSchema = z.object({
    code: z.string().max(80).default('CLIENT_ERROR'),
    message: z.string().max(400),
    route: z.string().max(120).default('/'),
  });

  router.post('/logs/error', sensitiveLimiter, (req, res) => {
    const parsed = errorLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid error report.' });
      return;
    }
    const safeMessage = scrubPii(parsed.data.message);
    console.error(`[ClientError] ${getPhnomPenhNow().iso} route=${parsed.data.route} code=${parsed.data.code} msg=${safeMessage}`);
    res.status(202).json({ logged: true });
  });

  return router;
}

export async function createServerApp(options: CreateAppOptions = {}) {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Apply baseline security headers to web pages and static responses as well as API routes
  app.use((req, res, next) => {
    if (!req.path.startsWith('/api')) {
      applyBaseSecurityHeaders(res, isProd, false);
    }
    next();
  });

  app.use('/api', createApiRouter(options));

  if (!isProd && process.env.VITEST !== 'true') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
        fallthrough: true,
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === 'sw.js' || base === 'manifest.webmanifest' || base.startsWith('workbox-')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectExecution) {
  const port = Number(process.env.PORT ?? 3000);
  createServerApp()
    .then((app) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`Smart Attendance server listening on http://0.0.0.0:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
