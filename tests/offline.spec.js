// Installing and offline use: npm run test:browser
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const ROOT = path.join(__dirname, '..');

// Load twice: the first visit installs the worker, the second is served by it
async function installed(page, url) {
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('the manifest is valid and its icons load', async ({ page, request }) => {
  await page.goto('/');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.name).toBe('Calculator of the Pharaohs');
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some(i => i.purpose === 'maskable')).toBe(true);
  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  for (const src of [...manifest.icons.map(i => i.src), touchIcon]) {
    expect((await request.get('/' + src)).ok(), src).toBe(true);
  }
});

test('the offline list covers every local file the page loads', async ({ page }) => {
  await page.goto('/');
  const used = await page.evaluate(() => [...document.querySelectorAll('link[href], script[src]')]
    .map(e => new URL(e.getAttribute('href') || e.getAttribute('src'), location.href))
    .filter(u => u.origin === location.origin).map(u => u.pathname.slice(1)));
  const worker = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  expect(used.length).toBeGreaterThan(4);
  for (const file of used) expect(worker, file).toContain(`'${file}'`);
});

test('after one visit the calculator works offline, hieroglyphs included', async ({ page, context, browserName }) => {
  await installed(page, '/');
  // Playwright's WebKit can't reload through a service worker while offline
  if (browserName === 'webkit') return;
  await context.setOffline(true);
  await page.reload();
  await page.keyboard.type('12+3=');
  await expect(page.locator('#hieroglyph-num')).toHaveText('𓎆𓏺𓏺𓏺𓏺𓏺');
  await expect.poll(() => page.evaluate(() => [...document.fonts]
    .some(f => f.family.includes('Hieroglyphs') && f.status === 'loaded'))).toBe(true);
});

test('a connection that hangs falls back to the saved copy', async ({ browser, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright’s WebKit can’t reload through a service worker without a network');
  let hang = false;
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    if (hang) return;   // connected, but never answers
    const target = path.join(ROOT, req.url === '/' ? 'index.html' : path.normalize(req.url));
    fs.readFile(target, (err, body) => {
      res.writeHead(err ? 404 : 200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' });
      res.end(body);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const url = `http://127.0.0.1:${server.address().port}/`;
    await installed(page, url);
    hang = true;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.keyboard.type('7');
    await expect(page.locator('#hieroglyph-num')).toHaveText('𓏺𓏺𓏺𓏺𓏺𓏺𓏺');
  } finally {
    await context.close();
    server.closeAllConnections();
    server.close();
  }
});
