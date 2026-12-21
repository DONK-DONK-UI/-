'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const output = process.env.SUNSHINE_VISUAL_OUTPUT || path.resolve(__dirname, '../../verification/visual');
const baseline = process.env.SUNSHINE_VISUAL_BASELINE === '1';
const user = { id: 'visual-user', uid: 'VISUAL-ACCOUNT-20261022', username: '视觉验收账号', email: 'visual@example.test', avatar: null, address: null, balanceCents: 0, balance: '0.00', createdAt: '2026-10-22' };
const works = ['雨后的一封信', '午后的白衬衫', '山间旧事', '海边的散步'].map((name, i) => ({
  id: 'visual-' + i, name, tagline: ['雨停了，木头与空气都变得安静。', '日光落在柔软的衣领上。', '把远行中安静的一刻留下。', '留住海风吹过的片刻。'][i],
  description: '仅用于隔离视觉验收的作品数据，不代表真实用户的生成结果。',
  cover: '/assets/covers/cover-0' + (i + 1) + '.svg', certificateId: 'SUNSHINE-TEST-20261022-' + i,
  fingerprint: 'VISUAL-TEST-ONLY', feelings: ['清透', '木质'],
  feelingProfile: [{ label: '自然感', high: ['清透', '木质'], low: [], intensity: 2 }],
  interpretation: { feelings: ['清透', '木质'], quote: '窗外的雨声停了。', source: '来自本测试的文字素材。', translation: '以清透的气息表达雨后的片刻。', generatedBy: 'template' },
  sourceText: '窗外的雨声停了，留住这个安静的下午。', listingId: null, createdAt: '2026-10-22T06:00:00Z', isOwner: true,
}));
const order = { id: 'visual-order', orderNumber: 'SUNSHINE-TEST-20261022-001', kind: 'FORMULA', status: 'PENDING', statusLabel: '待付款', paymentStage: 'UNPAID', amount: '9.90', createdAt: '2026-10-22T06:00:00Z', sourceText: works[0].sourceText, assetId: null, asset: null, ready: true, rating: null, reviewedAt: null };

async function run(browser, origin, viewport, label) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const state = { authenticated: true, empty: false, brokenAsset: false };
  const errors = [], unexpected = [], shots = [];
  context.on('page', (p) => p.on('pageerror', (error) => errors.push(error.message)));
  await context.route('**/*', async (route) => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    let body, status = 200;
    switch (url.pathname) {
      case '/api/auth/me': body = state.authenticated ? { authenticated: true, user } : { authenticated: false }; break;
      case '/api/auth/config': body = { emailDomains: [], userCount: 0, mailAvailable: true }; break;
      case '/api/app/config': body = { formulaPrice: '9.90', presetCovers: works.map((w) => w.cover) }; break;
      case '/api/app/info': body = Object.fromEntries(['price', 'data', 'help'].map((k) => [k, { title: k, paragraphs: ['隔离验收说明'] }])); break;
      case '/api/survey/status': body = { answered: true }; break;
      case '/api/me/assets': body = { assets: state.empty ? [] : works }; break;
      case '/api/me/orders': body = { orders: state.empty ? [] : [order] }; break;
      case '/api/app/assets/visual-0': status = state.brokenAsset ? 404 : 200; body = state.brokenAsset ? { error: '验收错误状态' } : { asset: works[0] }; break;
      case '/api/app/orders/visual-order':
      case '/api/app/orders/visual-order/pay-query': body = { order }; break;
      case '/api/app/pay/status': body = { available: true }; break;
      default: unexpected.push(request.method() + ' ' + url.pathname); status = 404; body = { error: 'Unmocked API' };
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const page = await context.newPage();
  async function capture(name, selector) {
    await page.locator(selector).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(async () => { await Promise.all([...document.images].map((img) => img.complete ? Promise.resolve() : new Promise((resolve) => { img.onload = resolve; img.onerror = resolve; }))); });
    const geometry = await page.evaluate(() => {
      const shell = document.querySelector('.app-shell, .auth-page, .soon, .sv');
      const nav = document.querySelector('.app-tabs');
      const images = [...document.images].filter((img) => img.getBoundingClientRect().width > 0);
      return { width: innerWidth, scroll: document.documentElement.scrollWidth, shell: shell.getBoundingClientRect().width, paper: getComputedStyle(shell).backgroundColor, brand: getComputedStyle(shell).getPropertyValue('--sf-brand').trim(), nav: nav?.getBoundingClientRect().width, brokenImages: images.filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.src) };
    });
    assert.ok(geometry.scroll <= geometry.width + 1, name + ' horizontal overflow');
    assert.deepEqual(geometry.brokenImages, [], name + ' broken images');
      if (name.startsWith('sample-')) {
        const heading = await page.locator('.collection-head h2').evaluate((node) => ({ client: node.clientWidth, scroll: node.scrollWidth }));
        assert.equal(heading.scroll, heading.client, name + ' collection heading width');
      }
    if (!baseline) {
      assert.equal(geometry.brand, '#53675a', name + ' shared accent');
      assert.equal(geometry.paper, 'rgb(248, 247, 244)', name + ' shared surface');
      assert.equal(Math.round(geometry.shell), Math.min(viewport.width, 680), name + ' consistent width');
      if (geometry.nav) assert.equal(geometry.nav, geometry.shell, name + ' navigation alignment');
    }
    const file = label + '-' + name + '.png';
    await page.screenshot({ path: path.join(output, file), fullPage: true });
    shots.push({ page: name, file, ...geometry });
  }
  try {
    await page.goto(origin + '/app/make'); await capture('make', '.make-v12-hero');
    await page.goto(origin + '/app/market'); await capture('market', '.market-soon');
    assert.equal(await page.getByRole('button', { name: /购买|上架|付款/ }).count(), 0, 'market remains closed');
    await page.getByRole('button', { name: /回到创作/ }).click(); await page.waitForURL('**/app/make');
    await page.goto(origin + '/app/me'); await capture('collection', '.work-card');
    assert.equal(await page.locator('.work-card').count(), works.length);
    await page.getByRole('button', { name: new RegExp(works[0].name) }).click();
    await page.getByRole('heading', { name: works[0].name, exact: true }).waitFor();
    await capture('work', '.work-title');
    if (!baseline) assert.equal(await page.locator('.app-tab.is-active').textContent(), '我的');
    await page.getByRole('button', { name: '更换封面', exact: true }).click();
    await capture('cover-picker', '.cover-picker');
    await page.goto(origin + '/app/sample'); await capture('sample-collection', '.work-card');
    await page.goto(origin + '/app/me');
    await page.getByRole('tab', { name: '我的订单', exact: true }).click(); await capture('orders', '.me-order');
    await page.getByRole('link', { name: '去付款', exact: true }).click(); await capture('order', '.order-amount');
    await page.goto(origin + '/app/me');
    await page.getByRole('tab', { name: '账户与资料', exact: true }).click(); await capture('account', '.me-account');
    await page.getByRole('button', { name: /收货地址/ }).click(); await capture('address-sheet', '[role="dialog"]');
    const sheet = await page.locator('[role="dialog"]').boundingBox();
    assert.ok(sheet.width <= viewport.width + 1 && sheet.x >= -1, 'sheet stays inside viewport');
    await page.goto(origin + '/app/perfume'); await capture('perfume-planning', '.soon');
    await page.goto(origin + '/app/survey'); await capture('survey', '.sv__done');
    state.empty = true;
    await page.goto(origin + '/app/me'); await capture('empty-collection', '.me-empty');
    await page.getByRole('tab', { name: '我的订单', exact: true }).click(); await capture('empty-orders', '.me-empty');
    state.authenticated = false;
    await page.goto(origin + '/app/login'); await capture('login', '.auth-page');
    await page.goto(origin + '/app/login?mode=register'); await capture('register', '.auth-page');
    await page.goto(origin + '/app/sample'); await capture('sample-structure', '.sample-steps');
    state.authenticated = true; state.brokenAsset = true;
    await page.goto(origin + '/app/asset/visual-0'); await capture('work-error', '.app-empty');
    assert.deepEqual(errors, [], 'browser runtime errors'); assert.deepEqual(unexpected, [], 'unexpected business requests');
    console.log('PASS visual pages ' + label + ': ' + shots.length + ' states, no overflow or broken images');
    return { label, viewport, shots, errors, unexpected };
  } finally { await context.close(); }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  let server, browser;
  try {
    let origin = process.env.SUNSHINE_VISUAL_BASE_URL;
    if (!origin) { const { createServer } = await import('vite'); server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' }); await server.listen(); origin = 'http://127.0.0.1:' + server.httpServer.address().port; }
    browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: 'msedge' } : {}) });
    const results = [];
    for (const [label, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 390, height: 844 }], ['small-mobile', { width: 375, height: 667 }]]) results.push(await run(browser, origin, viewport, label));
    if (process.env.SUNSHINE_REFERENCE_HTML) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await context.route('https://**', (route) => route.abort());
      const page = await context.newPage(); await page.goto(pathToFileURL(process.env.SUNSHINE_REFERENCE_HTML).href);
      for (const name of ['make', 'market', 'me', 'works']) { await page.evaluate((p) => window.go(p), name); await page.screenshot({ path: path.join(output, 'reference-' + name + '.png'), fullPage: true }); }
      await context.close();
    }
    fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ passed: true, baseline, browser: browser.version(), businessApis: 'isolated test fixtures only', results }, null, 2));
  } finally { if (browser) await browser.close(); if (server) await server.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
