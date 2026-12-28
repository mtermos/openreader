export type RequiredAuthEnv = {
  authSecret: string;
  baseUrl: string;
};

function getRequiredEnvValue(name: 'AUTH_SECRET' | 'BASE_URL'): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}. `
      + 'OpenReader requires both AUTH_SECRET and BASE_URL at startup.',
    );
  }
  return value;
}

export function getRequiredAuthEnv(): RequiredAuthEnv {
  return {
    authSecret: getRequiredEnvValue('AUTH_SECRET'),
    baseUrl: getRequiredEnvValue('BASE_URL'),
  };
}

/**
 * Get the required auth base URL.
 */
export function getAuthBaseUrl(): string {
  return getRequiredAuthEnv().baseUrl;
}
