import { test as base, expect } from '@playwright/test';
import { test, CAN_RUN_AUTHED, AUTH_SKIP_REASON } from '../../helpers/auth';
import { RecipelyApi } from '../../helpers/api';
import { dataOf } from '../../helpers/live';
import { AUTH_LOGOUT_PATH, AUTH_REFRESH_PATH, ME_PATH } from '../../helpers/config';

/**
 * Session renewal — `/auth/refresh` and `/auth/logout`. A refresh token works
 * once: each renewal replaces it, and logging out ends the whole chain.
 */
test.describe('Backend · session renewal', () => {
  base('an unknown refresh token is an encrypted 401', async ({ request }) => {
    const result = await new RecipelyApi(request).post(AUTH_REFRESH_PATH, { refreshToken: 'not-a-real-token' });
    expect(result.status).toBe(401);
    expect(result.envelope).toBeDefined();
  });

  base('logging out with nothing to end still succeeds', async ({ request }) => {
    expect((await new RecipelyApi(request).post(AUTH_LOGOUT_PATH, {})).status).toBe(204);
  });

  test.describe('authenticated', () => {
    test.skip(!CAN_RUN_AUTHED, AUTH_SKIP_REASON);
    // A retry would start from a token this test has already spent.
    test.describe.configure({ retries: 0 });

    // Uses the run's one login, so it costs nothing from the login budget. The
    // access token the other specs share is not affected by ending the chain.
    test('renew → the old token is spent → log out → the chain is over', async ({ api, session }, info) => {
      test.skip(info.project.name !== 'backend-direct', 'Spends the shared refresh token: runs once.');
      test.skip(!session.refreshToken, 'This server hands out no refresh token.');

      const renewed = await api.post(AUTH_REFRESH_PATH, { refreshToken: session.refreshToken });
      expect(renewed.status).toBe(200);
      const next = dataOf(renewed);
      expect(next.user.id).toBe(session.user.id);
      expect(next.refreshToken !== session.refreshToken, 'the refresh token is replaced').toBe(true);
      expect((await api.get(ME_PATH, next.token)).status).toBe(200);

      expect((await api.post(AUTH_REFRESH_PATH, { refreshToken: session.refreshToken })).ok).toBe(false);

      expect((await api.post(AUTH_LOGOUT_PATH, { refreshToken: next.refreshToken })).status).toBe(204);
      expect((await api.post(AUTH_REFRESH_PATH, { refreshToken: next.refreshToken })).ok).toBe(false);
    });
  });
});
