import { test, expect } from '@playwright/test';
import { prepareNetwork } from '../../helpers/network';
import { RecipelyApi } from '../../helpers/api';
import { login, deleteRecipe, sampleRecipeBody, CAN_RUN_AUTHED, AUTH_SKIP_REASON } from '../../helpers/auth';
import { RECIPES_PATH, TEST_EMAIL, TEST_PASSWORD } from '../../helpers/config';
import { dataOf } from '../../helpers/live';

/**
 * Somebody who avoids milk opens a recipe with butter in the editor: the notice
 * names it, and a changed line is called unread, never fine. Gated like the
 * other live web specs (`RECIPELY_UI_E2E=1`); no AI is called.
 */
const LIVE = process.env.RECIPELY_UI_E2E === '1';
const PROJECTS = ['desktop-chromium', 'mobile-pixel'];

test.use({ locale: 'en-US' });

test.describe('Live · the allergy notice in the recipe editor', () => {
  test.skip(!LIVE, 'Set RECIPELY_UI_E2E=1 to run the live web smoke.');
  test.skip(!CAN_RUN_AUTHED, AUTH_SKIP_REASON);
  test.beforeEach(({}, info) => test.skip(!PROJECTS.includes(info.project.name), 'Runs on one desktop and one phone only.'));


  test('names what the cook avoids, and says a changed line was not checked', async ({ page, request }, info) => {
    const api = new RecipelyApi(request, 'en');
    const { token } = await login(request);
    const made = await api.post(RECIPES_PATH, { ...sampleRecipeBody('diet'), ingredients: { en: ['100 g cold butter', '2 onions'] } }, token);
    expect(made.status).toBe(201);
    const id = dataOf(made).id as string;
    try {
      await prepareNetwork(page);
      await page.goto('/login', { waitUntil: 'networkidle' });
      await page.getByPlaceholder('Email').fill(TEST_EMAIL);
      await page.getByPlaceholder('Password').fill(TEST_PASSWORD);
      await page.getByText('Sign in', { exact: true }).click();
      await page.waitForURL(/\/recipes/, { timeout: 30_000 });
      await page.goto('/diet', { waitUntil: 'networkidle' });
      await page.getByRole('checkbox', { name: 'Milk' }).click();

      await page.goto(`/create-recipe?editRecipeId=${id}`, { waitUntil: 'networkidle' });
      await expect(page.getByText('You avoid milk')).toBeVisible();
      await expect(page.getByText('100 g cold butter (milk)')).toBeVisible();
      await page.getByText('You avoid milk').scrollIntoViewIfNeeded();
      await info.attach('found', { body: await page.screenshot(), contentType: 'image/png' });

      const line = page.locator('input, textarea').filter({ visible: true });
      const butter = await line.evaluateAll((all) => all.findIndex((field) => /butter/.test((field as HTMLInputElement).value)));
      await line.nth(butter).fill('100 g oat spread');
      await expect(page.getByText('We haven’t checked the ingredients you changed. Read them yourself.')).toBeVisible();
      await expect(page.getByText(/We found nothing you avoid/)).toHaveCount(0);
      await info.attach('changed', { body: await page.screenshot(), contentType: 'image/png' });
    } finally {
      await deleteRecipe(api, token, id);
    }
  });
});
