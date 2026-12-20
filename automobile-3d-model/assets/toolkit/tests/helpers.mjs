import { startServer } from '../tools/serve.mjs';
import { launchBrowser } from '../tools/render.mjs';

export const FIXTURE_REGISTRY = '/tests/fixtures/registry.json';
export const FIXTURE_ID = 'test-vehicle';

/** Starts the static server + Chromium. Returns { srv, browser, open(query, viewport) , close() }.
 * managerTools: the MODEL_MANAGER_TOOLS setting the server reports (on by default here: the viewer then shows source data). */
export async function setup({ managerTools = true } = {}) {
  const srv = await startServer({ port: 0, managerTools });
  const browser = await launchBrowser();
  const pages = [];
  async function open(query = {}, viewport = { width: 1280, height: 720 }) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    page.consoleProblems = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') page.consoleProblems.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => page.consoleProblems.push(`pageerror: ${e.message}`));
    const q = new URLSearchParams({ model: FIXTURE_ID, registry: FIXTURE_REGISTRY, ...query });
    await page.goto(`${srv.url}/viewer/index.html?${q}`);
    await page.waitForFunction(() => window.__ready === true || window.__error, null, { timeout: 120000 });
    const err = await page.evaluate(() => window.__error);
    if (err) throw new Error(`viewer failed to load: ${err}`);
    pages.push(page);
    return page;
  }
  return { srv, browser, open, close: async () => { await browser.close(); await srv.close(); } };
}

/** Runs fn in the page and returns the thrown error message (or null if it did not throw). */
export function throwsIn(page, fn, arg) {
  return page.evaluate(async ([src, a]) => {
    try { await (0, eval)(`(${src})`)(window.vehicleViewer, a); return null; } catch (e) { return `${e.name}: ${e.message}`; }
  }, [fn.toString(), arg]);
}
