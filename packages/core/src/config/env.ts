import { z } from 'zod';

const secret = (name: string) => z.string().min(32, `${name} must be at least 32 characters long`);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('eu-central-1'),
  S3_BUCKET: z.string().default('erechnung'),
  S3_ACCESS_KEY: z.string().default('erechnung'),
  S3_SECRET_KEY: z.string().default('erechnung-dev-secret'),
  KOSIT_URL: z.string().url().default('http://localhost:8081'),
  ZUGFERD_URL: z.string().url().default('http://localhost:8082'),
  VERAPDF_URL: z.string().url().default('http://localhost:8083'),
  JWT_ACCESS_SECRET: secret('JWT_ACCESS_SECRET'),
  JWT_REFRESH_SECRET: secret('JWT_REFRESH_SECRET'),
  DOWNLOAD_TOKEN_SECRET: secret('DOWNLOAD_TOKEN_SECRET'),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'ENCRYPTION_KEY must be 64 hex characters'),
  API_PORT: z.coerce.number().int().default(3000),
  PUBLIC_API_URL: z.string().url().default('http://localhost:3000'),
  WEB_URL: z.string().url().default('http://localhost:5173'),
  QUEUE_DASHBOARD_USER: z.string().default('admin'),
  QUEUE_DASHBOARD_PASSWORD: z.string().default('admin'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Validated environment; fails fast with a readable message when something is missing. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached && source === process.env) {
    return cached;
  }
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid environment:\n${problems.join('\n')}`);
  }
  if (source === process.env) {
    cached = result.data;
  }
  return result.data;
}

export const ENV = Symbol('ENV');
