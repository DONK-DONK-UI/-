'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { waitForAsync } = require('./browser_helpers.cjs');

const user = {
  id: 'test-A', uid: 'test-A', username: '测试账号', email: 'test@example.test',
  avatar: null, address: null, balanceCents: 0, balance: '0.00', createdAt: '2026-10-21',
};
const input = (page) => page.getByRole('textbox', { name: '输入你想变成香的内容', exact: true });

async function saved(page, text) {
  await waitForAsync(page, async (expected) => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('sunshine-make-drafts', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('drafts', 'readonly');
        const read = tx.objectStore('drafts').getAll();
        read.onsuccess = () => resolve(read.result.some((draft) => draft.text === expected));
        read.onerror = () => reject(read.error);
        tx.oncomplete = () => db.close();
      };
    });
  }, text);
}

async function smoke(browser, origin, viewport, label) {
  const context = await browser.newContext({ viewport });
  let authenticated = false;
  const errors = [], unexpected = [];
  context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)));
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    let body;
    switch (url.pathname) {
      case '/api/auth/me': body = authenticated ? { authenticated: true, user } : { authenticated: false }; break;
      case '/api/auth/config': body = { emailDomains: [], usernameRule: '', passwordRule: '', userCount: 0, mailAvailable: false }; break;
      case '/api/auth/login': authenticated = true; body = { user }; break;
      case '/api/auth/logout': authenticated = false; body = { ok: true }; break;
      case '/api/app/config': body = { formulaPrice: '9.90' }; break;
      case '/api/survey/status': body = { answered: false }; break;
      case '/api/app/info': body = Object.fromEntries(['price', 'data', 'help'].map((key) => [key, { title: key, paragraphs: ['测试说明'] }])); break;
      default: unexpected.push(url.pathname); body = { error: 'Unexpected test API' };
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  try {
    const a = await context.newPage();
    await a.goto(origin + '/app/make');
    await input(a).fill('A 标签的照片与文字');
    await a.locator('input[data-upload="image"]').setInputFiles(path.join(__dirname, '../public/brand/icon-black.png'));
    await a.waitForFunction(() => document.querySelectorAll('.file-list li').length === 1);
    await a.locator('input[data-upload="file"]').setInputFiles({ name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('a local test document') });
    await a.waitForFunction(() => document.querySelectorAll('.file-list li').length === 2);
    await saved(a, 'A 标签的照片与文字');

    const b = await context.newPage();
    await b.goto(origin + '/app/make');
    await input(b).waitFor();
    assert.equal(await input(b).inputValue(), '');
    await input(b).fill('B 标签独立草稿');
    await saved(b, 'B 标签独立草稿');
    await a.reload();
    await input(a).waitFor();
    assert.equal(await input(a).inputValue(), 'A 标签的照片与文字');
    assert.equal(await a.locator('.file-list li').count(), 2);
    await b.close();

    await a.getByRole('button', { name: '开始调香 · ¥9.90', exact: true }).click();
    await a.waitForURL('**/app/login?*');
    await a.getByRole('button', { name: '暂不登录，返回继续创作', exact: false }).click();
    await input(a).waitFor();
    assert.equal(await input(a).inputValue(), 'A 标签的照片与文字');
    assert.equal(await a.locator('.file-list li').count(), 2);

    await a.getByRole('button', { name: '开始调香 · ¥9.90', exact: true }).click();
    await a.locator('input[autocomplete="username"]').fill('test@example.test');
    await a.locator('input[type="password"]').fill('test-password');
    await a.locator('button[type="submit"]').click();
    await a.waitForURL('**/app/make');
    await input(a).waitFor();
    assert.equal(await input(a).inputValue(), 'A 标签的照片与文字');
    assert.equal(await a.locator('.file-list li').count(), 2);
    await a.reload();
    await input(a).waitFor();
    assert.equal(await input(a).inputValue(), 'A 标签的照片与文字');
    assert.equal(await a.locator('.file-list li').count(), 2);

    const geometry = await a.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
    assert.ok(geometry.scroll <= geometry.width + 1, 'page overflows horizontally: ' + JSON.stringify(geometry));
    if (process.env.SUNSHINE_TEST_ARTIFACTS) {
      fs.mkdirSync(process.env.SUNSHINE_TEST_ARTIFACTS, { recursive: true });
      await a.screenshot({ path: path.join(process.env.SUNSHINE_TEST_ARTIFACTS, label + '.png'), fullPage: true });
    }
    await a.goto(origin + '/app/make?shared=1');
    await a.getByRole('button', { name: '结束本次使用', exact: true }).waitFor();
    await a.goto(origin + '/app/make?shared=0');
    await input(a).waitFor();
    assert.equal(await a.getByRole('button', { name: '结束本次使用', exact: true }).count(), 1);
    await a.getByRole('button', { name: '结束本次使用', exact: true }).click();
    await a.waitForURL('**/app/make?shared=1');
    await input(a).waitFor();
    assert.equal(await input(a).inputValue(), '');
    assert.equal(await a.locator('.file-list li').count(), 0);
    assert.deepEqual(errors, [], 'browser runtime errors');
    assert.deepEqual(unexpected, [], 'unexpected API requests');
    console.log('PASS ' + label + ': rendering, two tabs, attachments, cancel/login/reload, shared-device reset');
  } finally { await context.close(); }
}

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' });
  let browser;
  try {
    await server.listen();
    const port = server.httpServer.address().port;
    const channel = process.env.SUNSHINE_BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : undefined);
    browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
    console.log('Browser: ' + browser.version());
    for (const [label, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }], ['small-mobile', { width: 375, height: 667 }]]) {
      await smoke(browser, 'http://127.0.0.1:' + port, viewport, label);
    }
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
