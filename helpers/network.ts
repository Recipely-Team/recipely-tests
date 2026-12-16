import type { Page } from '@playwright/test';

/** Ad servers. An automated browser must never load a live ad: it counts as invalid traffic. */
const AD_HOSTS = /^https?:\/\/([^/]+\.)?(googlesyndication\.com|doubleclick\.net|googleadservices\.com|adtrafficquality\.google)\//;
const API_HOSTS = /^https:\/\/(dev-)?api\.recipely\.net\//;

/**
 * Call before the first `page.goto`. Blocks ads everywhere and, with
 * `RECIPELY_PROXY_API=1` (a local build, whose origin the API's CORS refuses),
 * makes the API calls from Node and answers with the page's origin allowed.
 */
export async function prepareNetwork(page: Page): Promise<void> {
  await page.route(AD_HOSTS, (route) => route.abort());
  if (process.env.RECIPELY_PROXY_API !== '1') return;
  await page.route(API_HOSTS, async (route) => {
    const requested = route.request().headers();
    const cors = {
      'access-control-allow-origin': requested['origin'] ?? '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': requested['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    // A test may end with a call still in flight; that is not a failure.
    const response = await route.fetch().catch(() => null);
    if (response === null) return;
    await route.fulfill({ response, headers: { ...response.headers(), ...cors } }).catch(() => undefined);
  });
}
