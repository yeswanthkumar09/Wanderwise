import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const durationRegex = /^\d+[smhd]$/;

const baseEnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGO_REQUIRE_TRANSACTIONS: z.enum(['true', 'false']).optional(),
  FRONTEND_URL: z.string().url('FRONTEND_URL must be a valid URL'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_EXPIRY: z
    .string()
    .regex(durationRegex, 'ACCESS_TOKEN_EXPIRY must be like 15m or 900s')
    .default('15m'),
  REFRESH_TOKEN_EXPIRY: z
    .string()
    .regex(durationRegex, 'REFRESH_TOKEN_EXPIRY must be like 7d or 24h')
    .default('7d'),
  JWT_ISSUER: z.string().min(1).default('wanderwise-api'),
  JWT_AUDIENCE: z.string().min(1).default('wanderwise-client'),
  COOKIE_DOMAIN: z.string().optional().default(''),
  EMAIL_TRANSPORT_MODE: z.enum(['smtp', 'mock']).default('mock'),
  EMAIL_HOST: z.string().optional().default(''),
  EMAIL_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  EMAIL_USER: z.string().optional().default(''),
  EMAIL_PASSWORD: z.string().optional().default(''),
  EMAIL_FROM: z.string().min(3).default('Wanderwise <no-reply@wanderwise.app>'),
  CLOUDINARY_MODE: z.enum(['cloudinary', 'mock']).default('mock'),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  CLOUDINARY_FOLDER: z.string().min(1).default('wanderwise/destinations'),
  PYTHON_INTELLIGENCE_URL: z.string().url().optional().default('http://127.0.0.1:8000'),
  PYTHON_INTELLIGENCE_TOKEN: z.string().min(16).optional().default('wanderwise_internal_dev_secret_key'),
  ROUTING_PROVIDER_MODE: z.enum(['osrm', 'mock']).optional().default('mock'),
  ROUTING_REQUIRED: z.enum(['true', 'false']).optional(),
  OSRM_BASE_URL: z.string().url().optional().default('https://router.project-osrm.org'),
  AI_PROVIDER: z
    .enum(['openai', 'gemini', 'openai_compatible', 'mock', 'unconfigured'])
    .optional()
    .default('unconfigured'),
  AI_REQUIRED: z.enum(['true', 'false']).optional(),
  AI_MODEL: z.string().optional().default('gpt-4o-mini'),
  AI_API_KEY: z.string().optional().default(''),
  AI_BASE_URL: z.string().optional().default(''),
  AI_MAX_TOKENS: z.coerce.number().int().min(100).max(32000).optional().default(2048),
  AI_TEMPERATURE: z.coerce.number().min(0).max(2).optional().default(0.3),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).optional().default(25000),
  AI_MAX_TOOL_CALLS_PER_TURN: z.coerce.number().int().min(1).max(15).optional().default(6),
  WEATHER_PROVIDER_MODE: z.enum(['open-meteo', 'mock']).optional().default('open-meteo'),
  WEATHER_BASE_URL: z
    .string()
    .url()
    .optional()
    .default('https://api.open-meteo.com/v1/forecast'),
  DESTINATION_SEARCH_FALLBACK_ENABLED: z.enum(['true', 'false']).optional().default('true'),
  CURRENCY_EXCHANGE_RATES_JSON: z.string().optional().default(''),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
});

const PLACEHOLDER_PATTERNS = ['replace_with', 'changeme', 'example', 'placeholder'];
const DEV_PYTHON_INTELLIGENCE_TOKEN = 'wanderwise_internal_dev_secret_key';

function hasPlaceholderSecret(value) {
  const lower = String(value || '').toLowerCase();
  return PLACEHOLDER_PATTERNS.some((p) => lower.includes(p));
}

function parseExchangeRatesJson(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return null;
  if (trimmed.toUpperCase() === 'DISABLED') return {};
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('CURRENCY_EXCHANGE_RATES_JSON must be a JSON object mapping currency codes to positive numbers');
    }
    const normalized = {};
    for (const [code, val] of Object.entries(parsed)) {
      const num = Number(val);
      if (Number.isFinite(num) && num > 0) {
        normalized[String(code).trim().toUpperCase()] = num;
      }
    }
    return normalized;
  } catch (err) {
    throw new Error(`Invalid CURRENCY_EXCHANGE_RATES_JSON configuration: ${err.message}`);
  }
}

/**
 * Validates and normalizes environment configuration.
 * Fails safely when mandatory production settings are missing or use placeholder secrets.
 */
export function validateEnv(rawEnv = process.env) {
  const parsed = baseEnvSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const config = parsed.data;

  if (config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET) {
    throw new Error(
      'Invalid environment configuration: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct'
    );
  }

  const aiRequired =
    config.AI_REQUIRED !== undefined
      ? config.AI_REQUIRED === 'true'
      : config.NODE_ENV === 'production';
  const routingRequired =
    config.ROUTING_REQUIRED !== undefined
      ? config.ROUTING_REQUIRED === 'true'
      : config.NODE_ENV === 'production';

  if (config.NODE_ENV === 'production') {
    const secrets = [config.JWT_ACCESS_SECRET, config.JWT_REFRESH_SECRET];
    for (const secret of secrets) {
      if (hasPlaceholderSecret(secret)) {
        throw new Error(
          'Invalid environment configuration: placeholder JWT secrets are forbidden in production'
        );
      }
    }

    const explicitPythonToken = String(rawEnv.PYTHON_INTELLIGENCE_TOKEN || '').trim();
    if (
      !explicitPythonToken ||
      explicitPythonToken.length < 32 ||
      explicitPythonToken === DEV_PYTHON_INTELLIGENCE_TOKEN ||
      hasPlaceholderSecret(explicitPythonToken)
    ) {
      throw new Error(
        'Invalid environment configuration: PYTHON_INTELLIGENCE_TOKEN must be an explicit non-default secret of at least 32 characters in production'
      );
    }

    if (config.EMAIL_TRANSPORT_MODE !== 'smtp') {
      throw new Error(
        'Invalid environment configuration: EMAIL_TRANSPORT_MODE must be "smtp" in production'
      );
    }

    if (!config.EMAIL_HOST || !config.EMAIL_USER || !config.EMAIL_PASSWORD) {
      throw new Error(
        'Invalid environment configuration: EMAIL_HOST, EMAIL_USER, and EMAIL_PASSWORD are required for SMTP in production'
      );
    }
    if (
      hasPlaceholderSecret(config.EMAIL_HOST) ||
      hasPlaceholderSecret(config.EMAIL_USER) ||
      hasPlaceholderSecret(config.EMAIL_PASSWORD)
    ) {
      throw new Error(
        'Invalid environment configuration: placeholder SMTP credentials are forbidden in production'
      );
    }

    if (config.CLOUDINARY_MODE !== 'cloudinary') {
      throw new Error(
        'Invalid environment configuration: CLOUDINARY_MODE must be "cloudinary" in production'
      );
    }

    if (
      !config.CLOUDINARY_CLOUD_NAME ||
      !config.CLOUDINARY_API_KEY ||
      !config.CLOUDINARY_API_SECRET
    ) {
      throw new Error(
        'Invalid environment configuration: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required in production when CLOUDINARY_MODE=cloudinary'
      );
    }
    if (
      hasPlaceholderSecret(config.CLOUDINARY_CLOUD_NAME) ||
      hasPlaceholderSecret(config.CLOUDINARY_API_KEY) ||
      hasPlaceholderSecret(config.CLOUDINARY_API_SECRET)
    ) {
      throw new Error(
        'Invalid environment configuration: placeholder Cloudinary credentials are forbidden in production'
      );
    }

    if (routingRequired && config.ROUTING_PROVIDER_MODE === 'mock') {
      throw new Error(
        'Invalid environment configuration: ROUTING_PROVIDER_MODE cannot be "mock" in production when routing is required'
      );
    }

    if (config.AI_PROVIDER === 'mock') {
      throw new Error(
        'Invalid environment configuration: AI_PROVIDER="mock" is forbidden in production'
      );
    }

    if (aiRequired) {
      if (config.AI_PROVIDER === 'unconfigured') {
        throw new Error(
          'Invalid environment configuration: AI_PROVIDER cannot be "unconfigured" in production when AI is required'
        );
      }
      if (!config.AI_API_KEY || hasPlaceholderSecret(config.AI_API_KEY)) {
        throw new Error(
          'Invalid environment configuration: a valid non-placeholder AI_API_KEY is required in production'
        );
      }
    }
  }

  const resolvedLogLevel =
    config.LOG_LEVEL || (config.NODE_ENV === 'test' ? 'silent' : 'info');
  const requireTransactions =
    config.MONGO_REQUIRE_TRANSACTIONS !== undefined
      ? config.MONGO_REQUIRE_TRANSACTIONS === 'true'
      : config.NODE_ENV === 'production';

  return {
    port: config.PORT,
    nodeEnv: config.NODE_ENV,
    isProduction: config.NODE_ENV === 'production',
    isTest: config.NODE_ENV === 'test',
    mongodbUri: config.MONGODB_URI,
    mongo: {
      requireTransactions,
    },
    frontendUrl: config.FRONTEND_URL.replace(/\/+$/, ''),
    jwt: {
      accessSecret: config.JWT_ACCESS_SECRET,
      refreshSecret: config.JWT_REFRESH_SECRET,
      accessExpiry: config.ACCESS_TOKEN_EXPIRY,
      refreshExpiry: config.REFRESH_TOKEN_EXPIRY,
      issuer: config.JWT_ISSUER,
      audience: config.JWT_AUDIENCE,
    },
    cookie: {
      domain: config.COOKIE_DOMAIN || undefined,
    },
    email: {
      transportMode: config.EMAIL_TRANSPORT_MODE,
      host: config.EMAIL_HOST,
      port: config.EMAIL_PORT,
      user: config.EMAIL_USER,
      password: config.EMAIL_PASSWORD,
      from: config.EMAIL_FROM,
    },
    cloudinary: {
      mode: config.CLOUDINARY_MODE,
      cloudName: config.CLOUDINARY_CLOUD_NAME,
      apiKey: config.CLOUDINARY_API_KEY,
      apiSecret: config.CLOUDINARY_API_SECRET,
      folder: config.CLOUDINARY_FOLDER,
    },
    intelligence: {
      url: config.PYTHON_INTELLIGENCE_URL.replace(/\/+$/, ''),
      token: config.PYTHON_INTELLIGENCE_TOKEN,
    },
    routing: {
      mode: config.ROUTING_PROVIDER_MODE,
      required: routingRequired,
      osrmBaseUrl: config.OSRM_BASE_URL.replace(/\/+$/, ''),
    },
    ai: {
      provider: config.AI_PROVIDER,
      required: aiRequired,
      model: config.AI_MODEL,
      apiKey: config.AI_API_KEY,
      baseUrl: config.AI_BASE_URL ? config.AI_BASE_URL.replace(/\/+$/, '') : '',
      maxTokens: config.AI_MAX_TOKENS,
      temperature: config.AI_TEMPERATURE,
      timeoutMs: config.AI_TIMEOUT_MS,
      maxToolCallsPerTurn: config.AI_MAX_TOOL_CALLS_PER_TURN,
    },
    weather: {
      mode: config.WEATHER_PROVIDER_MODE,
      baseUrl: config.WEATHER_BASE_URL.replace(/\/+$/, ''),
    },
    search: {
      fallbackEnabled: config.DESTINATION_SEARCH_FALLBACK_ENABLED === 'true',
    },
    currency: {
      exchangeRates: parseExchangeRatesJson(config.CURRENCY_EXCHANGE_RATES_JSON),
    },
    logLevel: resolvedLogLevel,
  };
}

let cachedEnv = null;

export function getEnv() {
  if (!cachedEnv) {
    cachedEnv = validateEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache() {
  cachedEnv = null;
}
