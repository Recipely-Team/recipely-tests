import { test as base, expect } from '@playwright/test';
import { test, CAN_RUN_AUTHED, AUTH_SKIP_REASON, createRecipe, deleteRecipe } from '../../helpers/auth';
import { RecipelyApi } from '../../helpers/api';
import { API_V1_URL, RECIPES_PATH, recipeCommentPath, recipeCommentsPath, userRecipesPath } from '../../helpers/config';

/**
 * Cooked photos, comment reports and people blocks: the three features that
 * must answer correctly before the app that shows them goes to the stores.
 * Every test leaves the account as it found it.
 */
const NOBODY = '00000000-0000-4000-8000-000000000000';
/** The built-in recipes' owner; blocking it or posting on its recipes reaches no real person. */
const HOUSE_ACCOUNT = 'c75eda90-53e7-4708-b953-06f4b7c2bb2d';
const FEED = `${RECIPES_PATH}?page=1&pageSize=50`;
const HOUSE_RECIPES = `${userRecipesPath(HOUSE_ACCOUNT)}?page=1&pageSize=50`;

interface RecipeRow { id: string; image?: string }

/** Opens `{ data: … }`, whether the list inside is bare or a page. */
function rows<T>(decrypted: unknown): T[] {
  const data = (decrypted as { data?: T[] | { items?: T[] } })?.data;
  return Array.isArray(data) ? data : data?.items ?? [];
}

test.describe('Backend · community safety', () => {
  base('guests may look at cooked photos but not add, report or block', async ({ request }) => {
    const api = new RecipelyApi(request);
    const [recipe] = rows<RecipeRow>((await api.get(`${RECIPES_PATH}?page=1&pageSize=1`)).decrypted);
    expect(recipe).toBeTruthy();
    const photos = `/recipes/${recipe!.id}/cooked-photos`;
    expect((await api.get(photos)).status).toBe(200);
    expect((await api.post(`${photos}/${NOBODY}/report`, { reason: 'spam' })).status).toBe(401);
    expect((await api.post(`/recipes/${recipe!.id}/comments/${NOBODY}/report`, { reason: 'spam' })).status).toBe(401);
    expect((await api.post(`/users/${NOBODY}/block`, {})).status).toBe(401);
    expect((await api.get('/me/blocks')).status).toBe(401);
  });

  test.describe('authenticated', () => {
    // One after another: the block test blocks the house account for a moment, and a cooked
    // photo added to a house recipe in that moment is rightly refused (403), failing the run.
    test.describe.configure({ mode: 'serial' });
    test.skip(!CAN_RUN_AUTHED, AUTH_SKIP_REASON);

    test('block → listed → unblock → gone', async ({ api, session }, info) => {
      test.skip(info.project.name !== 'backend-direct', 'Changes one shared account: runs once.');
      const house = new Set(rows<RecipeRow>((await api.get(HOUSE_RECIPES)).decrypted).map((recipe) => recipe.id));
      const houseInFeed = async (): Promise<number> =>
        rows<RecipeRow>((await api.get(FEED, session.token)).decrypted).filter((recipe) => house.has(recipe.id)).length;
      expect(await houseInFeed()).toBeGreaterThan(0);
      const blocked = async (): Promise<boolean> => {
        const list = await api.get('/me/blocks?page=1&pageSize=50', session.token);
        expect(list.status).toBe(200);
        return JSON.stringify(list.decrypted).includes(HOUSE_ACCOUNT);
      };
      try {
        expect((await api.post(`/users/${HOUSE_ACCOUNT}/block`, {}, session.token)).status).toBe(204);
        expect(await blocked()).toBe(true);
        expect(await houseInFeed()).toBe(0);
      } finally {
        expect((await api.del(`/users/${HOUSE_ACCOUNT}/block`, session.token)).status).toBe(204);
      }
      expect(await blocked()).toBe(false);
      expect(await houseInFeed()).toBeGreaterThan(0);
    });

    test('nobody can block themselves', async ({ api, session }) => {
      const result = await api.post(`/users/${session.user.id}/block`, {}, session.token);
      expect(result.status).toBeGreaterThanOrEqual(400);
      expect(result.status).toBeLessThan(500);
    });

    test('a report needs a known reason and a comment that exists', async ({ api, session }) => {
      const id = await createRecipe(api, session.token, 'report');
      try {
        const report = `/recipes/${id}/comments/${NOBODY}/report`;
        expect((await api.post(report, { reason: 'because' }, session.token)).status).toBe(400);
        expect((await api.post(report, { reason: 'spam' }, session.token)).status).toBe(404);
      } finally {
        await deleteRecipe(api, session.token, id);
      }
    });

    test('nobody can report their own comment', async ({ api, session }, info) => {
      // Every new comment is read by an AI moderator, on a small daily quota.
      test.skip(info.project.name !== 'backend-direct', 'Spends AI quota: runs once.');
      const id = await createRecipe(api, session.token, 'own-report');
      try {
        const added = await api.post(recipeCommentsPath(id), { body: 'Lovely soup.', rating: 5 }, session.token, 45_000);
        expect(added.status).toBe(201);
        const commentId = (added.decrypted as { data?: { id?: string } }).data?.id ?? '';
        const result = await api.post(`${recipeCommentPath(id, commentId)}/report`, { reason: 'spam' }, session.token);
        expect(result.status).toBe(403);
      } finally {
        await deleteRecipe(api, session.token, id);
      }
    });

    test('cooked photo: add → listed → cannot report own → remove → gone', async ({ api, request, session }, info) => {
      // The photo is read by an AI moderator.
      test.skip(info.project.name !== 'backend-direct', 'Spends AI quota: runs once.');
      test.setTimeout(90_000);
      const recipe = rows<RecipeRow>((await api.get(HOUSE_RECIPES)).decrypted).find((row) => row.image?.startsWith('http'));
      expect(recipe).toBeTruthy();
      const cover = await request.get(recipe!.image!);
      expect(cover.ok()).toBe(true);
      const photos = `/recipes/${recipe!.id}/cooked-photos`;
      const added = await request.post(`${API_V1_URL}${photos}`, {
        headers: { Authorization: `Bearer ${session.token}` },
        multipart: { photo: { name: 'dish.jpg', mimeType: cover.headers()['content-type'] ?? 'image/jpeg', buffer: await cover.body() } },
        timeout: 60_000,
      });
      expect(added.status()).toBe(201);
      // Newest first; an interrupted run may have left older ones behind, so follow this one by its id.
      const mine = async (): Promise<string[]> =>
        rows<{ id: string; cookId: string }>((await api.get(photos, session.token)).decrypted)
          .filter((photo) => photo.cookId === session.user.id)
          .map((photo) => photo.id);
      const [photoId] = await mine();
      expect(photoId).toBeTruthy();
      try {
        expect((await api.post(`${photos}/${photoId}/report`, { reason: 'spam' }, session.token)).status).toBe(403);
      } finally {
        expect((await api.del(`${photos}/${photoId}`, session.token)).status).toBe(204);
      }
      expect(await mine()).not.toContain(photoId);
    });
  });
});
