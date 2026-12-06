import { describe, expect, it } from 'vitest';
import { validateEnv } from '../../src/config/env.js';

const VALID_BASE = {
  PORT: '5000',
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/wanderwise_dev',
  FRONTEND_URL: 'http://localhost:5173',
  JWT_ACCESS_SECRET: 'dev_access_secret_key_with_sufficient_length_32_plus',
  JWT_REFRESH_SECRET: 'dev_refresh_secret_key_with_sufficient_length_32_plus',
  ACCESS_TOKEN_EXPIRY: '15m',
  REFRESH_TOKEN_EXPIRY: '7d',
  EMAIL_TRANSPORT_MODE: 'mock',
};

const VALID_PRODUCTION_BASE = {
  ...VALID_BASE,
  NODE_ENV: 'production',
  FRONTEND_URL: 'https://app.wanderwise.travel',
  EMAIL_TRANSPORT_MODE: 'smtp',
  EMAIL_HOST: 'smtp.sendgrid.net',
  EMAIL_USER: 'apikey',
  EMAIL_PASSWORD: 'prod_smtp_live_credential_secret_value_123456',
  CLOUDINARY_MODE: 'cloudinary',
  CLOUDINARY_CLOUD_NAME: 'wanderwise-prod-cloud',
  CLOUDINARY_API_KEY: '918273645512345',
  CLOUDINARY_API_SECRET: 'prod_cloudinary_secret_value_with_entropy_9988',
  ROUTING_PROVIDER_MODE: 'osrm',
  AI_PROVIDER: 'openai',
  AI_API_KEY: 'live-openai-credential-string-not-printed-in-logs',
  PYTHON_INTELLIGENCE_TOKEN: 'prod_internal_ml_service_token_with_32_plus_chars',
};

describe('Environment Configuration Validation', () => {
  it('accepts valid configuration and normalizes trailing slashes', () => {
    const config = validateEnv({
      ...VALID_BASE,
      FRONTEND_URL: 'http://localhost:5173/',
    });
    expect(config.frontendUrl).toBe('http://localhost:5173');
    expect(config.jwt.accessExpiry).toBe('15m');
    expect(config.mongo.requireTransactions).toBe(false);
  });

  it('requires transactions by default in production and honors explicit MONGO_REQUIRE_TRANSACTIONS', () => {
    const prodConfig = validateEnv({
      ...VALID_PRODUCTION_BASE,
    });
    expect(prodConfig.mongo.requireTransactions).toBe(true);
    expect(prodConfig.ai.required).toBe(true);
    expect(prodConfig.routing.required).toBe(true);

    const devStrict = validateEnv({
      ...VALID_BASE,
      NODE_ENV: 'development',
      MONGO_REQUIRE_TRANSACTIONS: 'true',
    });
    expect(devStrict.mongo.requireTransactions).toBe(true);
  });

  it('rejects missing mandatory variables or short JWT secrets', () => {
    expect(() =>
      validateEnv({
        ...VALID_BASE,
        MONGODB_URI: '',
      })
    ).toThrow(/Invalid environment configuration/);

    expect(() =>
      validateEnv({
        ...VALID_BASE,
        JWT_ACCESS_SECRET: 'too-short',
      })
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects identical access and refresh secrets', () => {
    expect(() =>
      validateEnv({
        ...VALID_BASE,
        JWT_REFRESH_SECRET: VALID_BASE.JWT_ACCESS_SECRET,
      })
    ).toThrow(/must be distinct/);
  });

  it('fails safely in production when placeholder secrets or missing SMTP credentials are used', () => {
    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        JWT_ACCESS_SECRET: 'replace_with_strong_access_secret_min_32_chars',
      })
    ).toThrow(/placeholder JWT secrets/);

    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        EMAIL_HOST: '',
      })
    ).toThrow(/EMAIL_HOST/);
  });

  it('rejects mock/unconfigured services and hardcoded/weak secrets in production without leaking secret values', () => {
    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        EMAIL_TRANSPORT_MODE: 'mock',
      })
    ).toThrow(/EMAIL_TRANSPORT_MODE must be "smtp"/);

    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        CLOUDINARY_MODE: 'mock',
      })
    ).toThrow(/CLOUDINARY_MODE must be "cloudinary"/);

    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        ROUTING_PROVIDER_MODE: 'mock',
      })
    ).toThrow(/ROUTING_PROVIDER_MODE cannot be "mock"/);

    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        AI_PROVIDER: 'mock',
      })
    ).toThrow(/AI_PROVIDER="mock" is forbidden/);

    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        AI_PROVIDER: 'unconfigured',
        AI_API_KEY: '',
      })
    ).toThrow(/AI_PROVIDER cannot be "unconfigured"/);

    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        AI_API_KEY: '',
      })
    ).toThrow(/AI_API_KEY/);

    expect(() =>
      validateEnv({
        ...VALID_PRODUCTION_BASE,
        PYTHON_INTELLIGENCE_TOKEN: 'wanderwise_internal_dev_secret_key',
      })
    ).toThrow(/PYTHON_INTELLIGENCE_TOKEN/);

    const omittedTokenEnv = { ...VALID_PRODUCTION_BASE };
    delete omittedTokenEnv.PYTHON_INTELLIGENCE_TOKEN;
    expect(() => validateEnv(omittedTokenEnv)).toThrow(/PYTHON_INTELLIGENCE_TOKEN/);

    // Explicit opt-out flags still forbid mock AI while allowing unconfigured AI / non-required routing
    const optionalServicesProd = validateEnv({
      ...VALID_PRODUCTION_BASE,
      AI_REQUIRED: 'false',
      AI_PROVIDER: 'unconfigured',
      AI_API_KEY: '',
      ROUTING_REQUIRED: 'false',
      ROUTING_PROVIDER_MODE: 'mock',
    });
    expect(optionalServicesProd.ai.required).toBe(false);
    expect(optionalServicesProd.routing.required).toBe(false);
  });
});
