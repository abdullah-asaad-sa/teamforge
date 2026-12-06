import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envFile = [resolve('.env'), resolve('../../.env')].find((file) => existsSync(file));
if (envFile) process.loadEnvFile(envFile);

export function allowedOrigins(): string[] {
  return (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function accessTokenSecret(): string {
  return process.env.JWT_ACCESS_SECRET || 'dev-access-secret-teamforge-local';
}

export function validateProductionEnvironment() {
  if (process.env.NODE_ENV !== 'production') return;

  const httpsOrigin = (value: string | undefined) => {
    try {
      const url = new URL(value || '');
      return url.protocol === 'https:' && url.origin === value;
    } catch {
      return false;
    }
  };
  const secret = (value: string | undefined) => /^[a-f0-9]{64,}$/i.test(value || '');
  const required: Record<string, boolean> = {
    APP_URL: httpsOrigin(process.env.APP_URL),
    API_URL: httpsOrigin(process.env.API_URL),
    CORS_ORIGINS: allowedOrigins().every(httpsOrigin) && allowedOrigins().includes(process.env.APP_URL || ''),
    DATABASE_URL: Boolean(process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('teamforge_dev_pass')),
    JWT_ACCESS_SECRET: secret(process.env.JWT_ACCESS_SECRET),
    COOKIE_SECURE: process.env.COOKIE_SECURE === 'true',
    COOKIE_SAME_SITE: ['lax', 'strict', 'none'].includes(process.env.COOKIE_SAME_SITE || 'lax'),
    REDIS_PASSWORD: (process.env.REDIS_PASSWORD?.length ?? 0) >= 24,
    EMAIL_DRIVER: process.env.EMAIL_DRIVER === 'smtp',
    SMTP_HOST: Boolean(process.env.SMTP_HOST),
    EMAIL_FROM: Boolean(process.env.EMAIL_FROM && !process.env.EMAIL_FROM.endsWith('@teamforge.local')),
    STORAGE_DRIVER: ['local', 's3'].includes(process.env.STORAGE_DRIVER || 'local'),
  };

  if (process.env.STORAGE_DRIVER === 's3') {
    required.S3_BUCKET = Boolean(process.env.S3_BUCKET);
    required.S3_ACCESS_KEY = Boolean(process.env.S3_ACCESS_KEY && process.env.S3_ACCESS_KEY !== 'minioadmin');
    required.S3_SECRET_KEY = Boolean(process.env.S3_SECRET_KEY && process.env.S3_SECRET_KEY !== 'minioadmin');
  } else {
    required.STORAGE_SIGNING_SECRET = secret(process.env.STORAGE_SIGNING_SECRET) &&
      process.env.STORAGE_SIGNING_SECRET !== process.env.JWT_ACCESS_SECRET;
  }

  const invalid = Object.keys(required).filter((key) => !required[key]);
  if (invalid.length) throw new Error(`Invalid production configuration: ${invalid.join(', ')}`);
}
