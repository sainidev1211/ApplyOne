export interface GoogleConfig {
  enabled: boolean;
  clientId: string | null;
}

export function parseGoogleConfig(value: unknown): GoogleConfig {
  if (!value || typeof value !== 'object') throw new Error('Invalid Google configuration response.');
  const config = value as Record<string, unknown>;
  if (config.enabled === false && config.clientId === null) return { enabled: false, clientId: null };
  if (config.enabled === true && typeof config.clientId === 'string' &&
      /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(config.clientId)) {
    return { enabled: true, clientId: config.clientId };
  }
  throw new Error('Invalid Google configuration response.');
}
