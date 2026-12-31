import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { brokenLines, clearLog, hasDevice, processId, pushFile, setAnimations, setNetwork } from '../../helpers/android';
import { AUTH_SKIP_REASON, CAN_RUN_AUTHED, expect, test, type Session } from '../../helpers/auth';
import { ME_RECIPES_PATH } from '../../helpers/config';
import type { RecipelyApi } from '../../helpers/api';

/**
 * Creates a recipe in EVERY way the app offers, on a real Android build against dev.
 *
 * Each of these broke once while every other check was green: the app went white after an AI
 * recipe and again while reading a photo, a publish that worked was reported as failed, a
 * published recipe said "Only you can see this recipe", and the assistant answered "save it" by
 * asking to publish it. What was made stays on the dev test account and is listed at the end.
 *
 * About 15 model calls: `npm run android:tour -- --create`. Required before every app release.
 */
const FLOWS = path.join(process.cwd(), 'maestro/create');
const FIXTURES = path.join(process.cwd(), 'tests/fixtures');
const FLOW_TIMEOUT_MS = 8 * 60_000;

interface Row { readonly id: string }
let seen = new Set<string>();

const idsAt = async (api: RecipelyApi, session: Session, route: string): Promise<string[]> => {
  const answer = (await api.get(`${route}?page=1&pageSize=50`, session.token)).decrypted as { data: { items?: Row[] } | Row[] };
  return (Array.isArray(answer.data) ? answer.data : (answer.data.items ?? [])).map(({ id }) => id);
};

/** Runs one flow; what it prints is the reason when it fails. */
const run = (flow: string): void => {
  clearLog();
  let stopped = '';
  try {
    execFileSync('maestro', ['test', path.join(FLOWS, `${flow}.yaml`)], {
      cwd: path.join(process.cwd(), 'artifacts'),
      timeout: FLOW_TIMEOUT_MS,
      stdio: 'pipe',
    });
  } catch (error) {
    const { stdout, code } = error as { stdout?: Buffer; code?: string };
    const lines = String(stdout ?? '').trim().split('\n');
    const reasons = lines.filter((line) => /FAILED|not found|Error/.test(line));
    // A flow cut off by its time limit prints no failure: say where it was, never pass.
    stopped = `${flow} stopped (${code ?? 'failed'}): ${(reasons.length > 0 ? reasons : lines.slice(-2)).join('\n')}`;
  }
  expect.soft(brokenLines(), 'the system log reports a broken app').toEqual([]);
  expect.soft(processId(), 'the app is gone').not.toBe('');
  expect(stopped, 'the flow did not finish').toBe('');
};

test.describe('a recipe is created every way the app offers', () => {
  test.skip(!CAN_RUN_AUTHED, AUTH_SKIP_REASON);
  test.skip(process.env.RECIPELY_CREATE_E2E !== '1', 'spends model calls: set RECIPELY_CREATE_E2E=1');
  test.setTimeout(FLOW_TIMEOUT_MS * 2);

  test('what the account already has', async ({ api, session }) => {
    expect(hasDevice(), 'needs a running Android device with the app installed').toBe(true);
    seen = new Set(await idsAt(api, session, ME_RECIPES_PATH));
  });

  test('described to the AI, changed by it, saved', () => {
    run('01-describe-to-ai');
    run('02-refine-and-save');
  });
  test('written by hand', () => run('03-blank-recipe'));
  test('from a web page', () => run('04-web-link'));
  test('from a video', () => run('05-video-link'));
  test('from a photo of a recipe', () => {
    pushFile(path.join(FIXTURES, 'recipe.png'), 'Pictures');
    run('06-photo');
  });
  test('from a PDF', () => {
    pushFile(path.join(FIXTURES, 'recipe.pdf'), 'Download');
    run('07-pdf');
  });
  test('from what is in the fridge, then edited and copied, then published from the draft', () => {
    pushFile(path.join(FIXTURES, 'fridge.jpg'), 'Pictures');
    run('08-fridge');
    run('09-edit-and-copy');
    run('10-draft-to-published');
  });
  test('by the assistant', () => {
    setAnimations(false);
    try {
      run('11-assistant-acts');
    } finally {
      setAnimations(true);
    }
  });
  test('from a search that found nothing', () => run('12-from-empty-search'));
  test('without a connection it says so', () => {
    run('14-home');
    setNetwork(false);
    try {
      run('13-without-a-connection');
    } finally {
      setNetwork(true);
    }
  });

  // Listed, never deleted: only a person can tell a test's recipe from one somebody wants to keep.
  test('what it made is listed', async ({ api, session }) => {
    const made = (await idsAt(api, session, ME_RECIPES_PATH)).filter((id) => !seen.has(id));
    test.info().annotations.push({ type: 'recipes made by this run', description: made.join(' ') });
    console.log(`recipes made by this run on the dev test account: ${made.join(' ')}`);
    expect(made.length).toBeGreaterThan(0);
  });
});
