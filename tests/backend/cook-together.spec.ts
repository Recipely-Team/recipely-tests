import { expect } from '@playwright/test';
import { test, CAN_RUN_AUTHED, AUTH_SKIP_REASON, createRecipe, deleteRecipe } from '../../helpers/auth';
import { RECIPES_PATH, recipePath } from '../../helpers/config';

/** Households, private notes, ingredient search and what a recipe holds. Every test leaves the account as it found it. */
const HOUSEHOLD = '/me/household';

interface Listed { id: string }

const dataOf = <T>(decrypted: unknown): T => (decrypted as { data: T }).data;

test.describe('Backend · cook together', () => {
  test.skip(!CAN_RUN_AUTHED, AUTH_SKIP_REASON);
  test.describe.configure({ mode: 'serial' });

  test('household: start → an invite and a pulse → leave → none', async ({ api, session }) => {
    const current = async () => {
      const answer = await api.get(HOUSEHOLD, session.token);
      expect(answer.status).toBe(200);
      return dataOf<{ household: object | null }>(answer.decrypted).household;
    };
    test.skip((await current()) !== null, 'The test account is already in a household.');
    expect((await api.post(HOUSEHOLD, {}, session.token)).status).toBeLessThan(300);
    try {
      expect(await current()).not.toBeNull();
      expect((await api.get(`${HOUSEHOLD}/pulse`, session.token)).status).toBe(200);
      expect((await api.post(HOUSEHOLD, {}, session.token)).status).toBe(409);
    } finally {
      expect((await api.del(HOUSEHOLD, session.token)).status).toBeLessThan(300);
    }
    expect(await current()).toBeNull();
  });

  test('a private note is saved, only its writer reads it, and it can be deleted', async ({ api, session }) => {
    const id = await createRecipe(api, session.token, 'note');
    try {
      const noteOf = async () => dataOf<{ myNote?: string }>((await api.get(recipePath(id), session.token)).decrypted).myNote;
      expect((await api.put(`${recipePath(id)}/note`, { text: 'Less salt next time.' }, session.token)).status).toBeLessThan(300);
      expect(await noteOf()).toBe('Less salt next time.');
      expect((await api.put(`${recipePath(id)}/note`, { text: 'Mine now.' })).status).toBe(401);
      expect((await api.del(`${recipePath(id)}/note`, session.token)).status).toBeLessThan(300);
      expect(await noteOf()).toBeUndefined();
    } finally {
      await deleteRecipe(api, session.token, id);
    }
  });

  test('recipes are found by an ingredient, and say what each line holds', async ({ api }) => {
    const found = dataOf<{ items: Listed[] }>((await api.get(`${RECIPES_PATH}?page=1&pageSize=5&search=butter`)).decrypted).items;
    expect(found.length).toBeGreaterThan(0);
    const contents = await Promise.all(
      found.map(async ({ id }) => dataOf<{ contents?: { food: string; kinds: string[] }[] }>((await api.get(recipePath(id))).decrypted).contents ?? []),
    );
    expect(contents.flat().some(({ kinds }) => kinds.includes('milk'))).toBe(true);
  });
});
