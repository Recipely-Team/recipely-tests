import { test, expect, type Page } from '@playwright/test';
import { prepareNetwork } from '../../helpers/network';

/**
 * What someone without an account can do: browse, open a recipe, see the games.
 * Also the first check after a library update: any uncaught error fails it.
 */
test.describe('Web · guest journey', () => {
  let errors: string[];

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await prepareNetwork(page);
  });

  test.afterEach(() => {
    expect(errors, 'uncaught errors on the page').toEqual([]);
  });

  /** Cards are pressables, not links: the nearest focusable parent of a photo. */
  const firstCard = (page: Page) => page.locator('img').locator('xpath=ancestor::*[@tabindex="0"][1]').locator('visible=true').first();

  test('the feed lists recipes and a recipe opens with its ingredients', async ({ page }) => {
    await page.goto('/recipes', { waitUntil: 'load' });
    await firstCard(page).click({ timeout: 30_000 });
    await expect(page).toHaveURL(/\/recipes\/[^/?]+/);
    // Phones write the heading in capitals; each ingredient is a box to tick.
    await expect(page.getByText(/^ingredients$/i).locator('visible=true').first()).toBeVisible({ timeout: 20_000 });
    expect(await page.getByRole('checkbox').count()).toBeGreaterThan(1);
  });

  test('the Games page opens without an account', async ({ page }) => {
    await page.goto('/games', { waitUntil: 'load' });
    await expect(page.getByText('Games', { exact: true }).locator('visible=true').first()).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/\/games$/);
  });

  for (const path of ['/chef', '/shopping-list', '/diary']) {
    test(`${path} sends a guest to sign in, and remembers where they were going`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'load' });
      await expect(page).toHaveURL(new RegExp(`/login\\?redirect=${encodeURIComponent(path)}`), { timeout: 20_000 });
    });
  }
});
