import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).default('./data/resqgrid.db'),
  JWT_SECRET: z.string().optional(),
  DEMO_MODE: bool.default(false),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(10),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  OTP_TTL_SEC: z.coerce.number().int().positive().default(300),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  OTP_RESEND_SEC: z.coerce.number().int().nonnegative().default(30),
  OTP_MAX_PER_WINDOW: z.coerce.number().int().positive().default(3),
  OTP_WINDOW_SEC: z.coerce.number().int().positive().default(600),

  /** Abuse guard on the public citizen auth routes (OTP, verify, guest), per client IP. */
  PUBLIC_AUTH_IP_LIMIT: z.coerce.number().int().positive().default(30),
  PUBLIC_AUTH_IP_WINDOW_SEC: z.coerce.number().int().positive().default(600),
  /** Staff login attempts per account identifier per minute. */
  LOGIN_LIMIT_PER_MIN: z.coerce.number().int().positive().default(10),

  CITIZEN_TOKEN_DAYS: z.coerce.number().positive().default(30),
  GUEST_TOKEN_DAYS: z.coerce.number().positive().default(30),
  FIELD_TOKEN_DAYS: z.coerce.number().positive().default(7),
  CONTROL_TOKEN_HOURS: z.coerce.number().positive().default(12),

  SMS_PROVIDER: z.enum(['demo', 'msg91']).default('demo'),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID: z.string().optional(),

  AI_PROVIDER: z.enum(['none', 'anthropic']).default('none'),
  AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().optional(),
});

export type Config = z.infer<typeof Env> & { JWT_SECRET: string };

/** Reads and validates the environment. Exits with a clear message if anything is wrong. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Treat empty strings in .env as "not set" so defaults apply.
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined && v !== ''));
  const parsed = Env.safeParse(cleaned);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid API configuration (check api/.env):\n${lines}`);
  }
  const cfg = parsed.data;

  let secret = cfg.JWT_SECRET;
  if (!secret || secret === 'replace-with-64-hex-chars') {
    if (cfg.NODE_ENV !== 'test') {
      throw new Error(
        'JWT_SECRET is not set. Generate one with:\n' +
          '  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"\n' +
          'and put it in api/.env',
      );
    }
    secret = 'test-secret-only-for-tests-0123456789abcdef';
  }
  if (secret.length < 32 && cfg.NODE_ENV !== 'test') {
    throw new Error('JWT_SECRET must be at least 32 characters.');
  }
  if (cfg.NODE_ENV === 'production' && cfg.DEMO_MODE) {
    throw new Error('DEMO_MODE must be false when NODE_ENV=production.');
  }
  if (cfg.SMS_PROVIDER === 'msg91' && (!cfg.MSG91_AUTH_KEY || !cfg.MSG91_TEMPLATE_ID)) {
    throw new Error('SMS_PROVIDER=msg91 needs MSG91_AUTH_KEY and MSG91_TEMPLATE_ID.');
  }
  return { ...cfg, JWT_SECRET: secret };
}

let cached: Config | undefined;
/** Process-wide config, loaded once on first use. */
export function config(): Config {
  cached ??= loadConfig();
  return cached;
}
