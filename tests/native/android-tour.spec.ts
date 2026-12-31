import fs from 'node:fs';
import path from 'node:path';
import { brokenLines, clearLog, hasDevice, openPath, processId, screenshot, scrollDown, wordsOnScreen } from '../../helpers/android';
import { AUTH_SKIP_REASON, CAN_RUN_AUTHED, expect, test } from '../../helpers/auth';
import { ME_RECIPES_PATH, RECIPES_PATH, recipePath } from '../../helpers/config';

/**
 * Opens EVERY screen of the installed Android app and scrolls it.
 *
 * v1.19.0–v1.21.1 went white after an AI recipe: one value React Native's Android side does not
 * know tore the whole app down. No unit test, no iPhone and no browser shows that, and Android
 * keeps the process alive, so nothing is reported as a crash either. Only drawing the screen on
 * Android does.
 *
 * The list of screens is read from the app's own route folders: a new screen is toured the day
 * it is added. Signed in, against dev: `npm run android:tour` signs in first.
 */
const ROUTES = path.join(process.cwd(), process.env.RECIPELY_APP_DIR ?? '../recipely', 'src/presentation/app');
/** A white Pixel 3 screen with its status bar compresses to about 15 KB. */
const BLANK_BYTES = 24_000;
const SETTLE_MS = 1_800;

const routesUnder = (folder: string, prefix = ''): string[] =>
  !fs.existsSync(folder)
    ? []
    : fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        if (entry.isDirectory()) return routesUnder(path.join(folder, entry.name), `${prefix}/${entry.name}`);
        return entry.name === 'index.tsx' ? [prefix === '' ? '/' : prefix] : [];
      });

interface Row { readonly id: string; readonly ownerId?: string; readonly tips?: readonly string[] }

/** What `[recipeId]` and `[userId]` stand for: a published recipe, one with AI tips, and its cook. */
const ids = { recipe: '', withTips: '', user: '' };

test.describe('every screen draws on Android', () => {
  test.skip(!CAN_RUN_AUTHED, AUTH_SKIP_REASON);

  test.beforeEach(async ({ api, session }) => {
    test.skip(!hasDevice(), 'needs a running Android device with the app installed');
    if (ids.recipe !== '') return;
    const read = async <T>(route: string): Promise<T> => ((await api.get(route, session.token)).decrypted as { data: T }).data;
    const published = await read<{ items: Row[] }>(`${RECIPES_PATH}?page=1&pageSize=1`);
    const own = await read<{ items: Row[] }>(`${ME_RECIPES_PATH}?page=1&pageSize=20`);
    ids.recipe = published.items[0]?.id ?? '';
    ids.user = (await read<Row>(recipePath(ids.recipe))).ownerId ?? '';
    for (const { id } of own.items) {
      if (((await read<Row>(recipePath(id))).tips?.length ?? 0) === 0) continue;
      ids.withTips = id;
      break;
    }
  });

  /** A recipe page that says it cannot find the recipe draws nothing worth testing. */
  const NOT_FOUND = /off the menu/;

  const opensAndDraws = async (route: string, name: string): Promise<void> => {
    const before = processId();
    clearLog();
    openPath(route);
    await new Promise((done) => setTimeout(done, SETTLE_MS));
    scrollDown();
    const bytes = screenshot(`artifacts/android-tour/${name}.png`);
    expect.soft(brokenLines(), 'the system log reports a broken app').toEqual([]);
    expect.soft(bytes, 'the screen is blank').toBeGreaterThan(BLANK_BYTES);
    if (route.startsWith(`${RECIPES_PATH}/`)) expect.soft(wordsOnScreen(), 'the recipe was not found').not.toMatch(NOT_FOUND);
    expect(processId(), 'the app was restarted or is gone').toBe(before);
  };

  test('the tour knows the screens', () => expect(routesUnder(ROUTES).length).toBeGreaterThan(30));

  for (const route of routesUnder(ROUTES)) {
    test(`${route} opens`, () =>
      opensAndDraws(route.replace('[recipeId]', ids.recipe).replace('[userId]', ids.user), route.replaceAll(/\W+/g, '-').replace(/^-/, '') || 'root'));
  }

  // The card that blanked the app is only on recipes an AI wrote tips for.
  test('a recipe with tips opens', async () => {
    test.skip(ids.withTips === '', 'the test account has no recipe with tips');
    await opensAndDraws(recipePath(ids.withTips), 'recipe-with-tips');
  });
});
