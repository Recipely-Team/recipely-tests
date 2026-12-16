import { test as base, expect } from '@playwright/test';
import { test, CAN_RUN_AUTHED, AUTH_SKIP_REASON } from '../../helpers/auth';
import { RecipelyApi } from '../../helpers/api';
import { dataOf, errorOf } from '../../helpers/live';
import { GAMES_PATH, GAME_PLAYER_URL, JWKS_URL, ME_CHEF_PATH, gameSessionPath } from '../../helpers/config';

/**
 * The games hub and the chef every game draws. A game is a separate site: it
 * receives a ten-minute token and must never learn who the user is.
 */
test.describe('Backend · games and chef', () => {
  base('a guest can list the games, each with a secure address', async ({ request }) => {
    const result = await new RecipelyApi(request).get(GAMES_PATH);
    expect(result.status).toBe(200);
    test.skip(result.decrypted === undefined, 'Needs the real RECIPELY_API_AES_KEY.');
    const games: { id: string; name: string; url: string }[] = dataOf(result).games;
    for (const game of games) {
      expect(game.id).toBeTruthy();
      expect(game.name).toBeTruthy();
      expect(game.url).toMatch(/^https:\/\//);
    }
  });

  base('the signing key is public and holds no private part', async ({ request }) => {
    const res = await request.get(JWKS_URL);
    expect(res.status()).toBe(200);
    for (const key of (await res.json()).keys) {
      expect(key).toMatchObject({ kty: 'EC', crv: 'P-256' });
      expect(Object.keys(key)).not.toContain('d');
    }
  });

  base('a game without a valid token learns nothing, and a guest has no chef to save', async ({ request }) => {
    expect((await request.get(GAME_PLAYER_URL, { headers: { Authorization: 'Bearer nope' } })).status()).toBe(401);
    const api = new RecipelyApi(request);
    expect((await api.get(ME_CHEF_PATH)).status).toBe(401);
    expect((await api.post(gameSessionPath('tiny-diner'), {})).status).toBe(401);
  });

  test.describe('authenticated', () => {
    test.skip(!CAN_RUN_AUTHED, AUTH_SKIP_REASON);

    test('a game gets the chef and a name, never the account', async ({ api, request, session }) => {
      const games: { id: string }[] = dataOf(await api.get(GAMES_PATH)).games;
      test.skip(games.length === 0, 'No game is enabled on this server.');

      const opened = await api.post(gameSessionPath(games[0]!.id), {}, session.token);
      expect(opened.status, JSON.stringify(errorOf(opened))).toBe(201);
      const { token, expiresIn, playerId } = dataOf(opened);
      expect(expiresIn).toBe(600);

      const claims = Buffer.from(token.split('.')[1], 'base64url').toString('utf8');
      const player = await request.get(GAME_PLAYER_URL, { headers: { Authorization: `Bearer ${token}` } });
      expect(player.status()).toBe(200);
      const profile = await player.text();
      for (const seen of [claims, profile, playerId]) {
        expect(seen.includes(session.user.id), 'the account id stays private').toBe(false);
        expect(seen.includes(session.user.email), 'the email stays private').toBe(false);
      }
      expect(JSON.parse(profile).look ?? JSON.parse(profile).data?.look).toBeTruthy();
    });

    test('an unknown game is a 404', async ({ api, session }) => {
      expect((await api.post(gameSessionPath('no-such-game'), {}, session.token)).status).toBe(404);
    });

    // Saves the look the account already wears, so nothing changes.
    test('the chef can be saved, and an unknown item is refused', async ({ api, session }) => {
      const saved = await api.get(ME_CHEF_PATH, session.token);
      expect(saved.status).toBe(200);
      const { look } = dataOf(saved);

      const again = await api.put(ME_CHEF_PATH, look, session.token);
      expect(again.status, JSON.stringify(again.decrypted)).toBe(200);
      expect(dataOf(again).look).toEqual(look);

      const refused = await api.put(ME_CHEF_PATH, { ...look, hat: 'no-such-hat' }, session.token);
      expect(refused.ok).toBe(false);
      expect(refused.status).toBeLessThan(500);
      expect(dataOf(await api.get(ME_CHEF_PATH, session.token)).look).toEqual(look);
    });
  });
});
