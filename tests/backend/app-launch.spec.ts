import { test as base, expect } from '@playwright/test';
import { test, CAN_RUN_AUTHED, AUTH_SKIP_REASON } from '../../helpers/auth';
import { RecipelyApi } from '../../helpers/api';
import { dataOf } from '../../helpers/live';
import {
  APP_CAMPAIGNS_PATH,
  APP_VERSION_PATH,
  ASSISTANT_INTENT_TOKEN_PATH,
  ATTESTATION_CHALLENGE_PATH,
  SUBSCRIPTION_STATUS_PATH,
  SUBSCRIPTION_VERIFY_PATH,
} from '../../helpers/config';

/**
 * What the app asks for as it opens: is this version still allowed, is there a
 * campaign to show, is the user Premium. A wrong answer here locks people out
 * of the app, so each platform is checked.
 */
test.describe('Backend · app launch', () => {
  for (const platform of ['ios', 'android']) {
    base(`a future ${platform} version is never told to update`, async ({ request }) => {
      const result = await new RecipelyApi(request).get(`${APP_VERSION_PATH}?platform=${platform}&version=999.0.0`);
      expect(result.status).toBe(200);
      test.skip(result.decrypted === undefined, 'Needs the real RECIPELY_API_AES_KEY.');
      expect(dataOf(result).reason).toBeNull();
    });

    base(`campaigns load for ${platform}`, async ({ request }) => {
      const result = await new RecipelyApi(request).get(`${APP_CAMPAIGNS_PATH}?platform=${platform}&region=TR`);
      expect(result.status).toBe(200);
      test.skip(result.decrypted === undefined, 'Needs the real RECIPELY_API_AES_KEY.');
      expect(Array.isArray(dataOf(result).campaigns)).toBe(true);
    });
  }

  base('a version that is not major.minor.patch is refused', async ({ request }) => {
    expect((await new RecipelyApi(request).get(`${APP_VERSION_PATH}?platform=ios&version=latest`)).status).toBe(400);
  });

  base('a device check gets a challenge before sign-in', async ({ request }) => {
    expect((await new RecipelyApi(request).get(ATTESTATION_CHALLENGE_PATH)).status).toBe(200);
  });

  base('Premium and the Siri token refuse a guest', async ({ request }) => {
    const api = new RecipelyApi(request);
    expect((await api.get(SUBSCRIPTION_STATUS_PATH)).status).toBe(401);
    expect((await api.post(SUBSCRIPTION_VERIFY_PATH, {})).status).toBe(401);
    expect((await api.post(ASSISTANT_INTENT_TOKEN_PATH, {})).status).toBe(401);
  });

  test.describe('authenticated', () => {
    test.skip(!CAN_RUN_AUTHED, AUTH_SKIP_REASON);

    test('Premium status has an end date exactly when it is active', async ({ api, session }) => {
      const result = await api.get(SUBSCRIPTION_STATUS_PATH, session.token);
      expect(result.status).toBe(200);
      const { isPremium, expiresAt } = dataOf(result);
      expect(typeof isPremium).toBe('boolean');
      expect(expiresAt !== null).toBe(isPremium);
    });

    // Refused by the body check, before any store is asked.
    test('a purchase from an unknown store is refused', async ({ api, session }) => {
      const result = await api.post(
        SUBSCRIPTION_VERIFY_PATH,
        { platform: 'web', productId: 'x', transactionId: 'x', purchaseToken: null },
        session.token,
      );
      expect(result.status).toBe(400);
    });
  });
});
