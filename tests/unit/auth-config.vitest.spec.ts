import { describe, expect, test } from 'vitest';
import { getAuthBaseUrl, getRequiredAuthEnv } from '../../src/lib/server/auth/config';
import { withEnv } from './support/env';

describe('auth config contract', () => {
  test('reads required AUTH_SECRET and BASE_URL', async () => {
    await withEnv(
      {
        AUTH_SECRET: 'unit-secret-2',
        BASE_URL: 'http://localhost:3003',
      },
      async () => {
        expect(getRequiredAuthEnv()).toEqual({
          authSecret: 'unit-secret-2',
          baseUrl: 'http://localhost:3003',
        });
        expect(getAuthBaseUrl()).toBe('http://localhost:3003');
      },
    );
  });
});
