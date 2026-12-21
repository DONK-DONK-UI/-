'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { zip } = require('./zip_fixture.cjs');
const { waitForAsync } = require('./browser_helpers.cjs');
const user = { id: 'review-user', uid: 'review-user', username: 'review', email: 'review@example.test', avatar: null, address: null, balanceCents: 0, balance: '0.00', createdAt: '2026-10-22' };
const work = { id: 'asset1', name: '测试气味作品', tagline: '测试记录', description: '来自测试接口的数字气味作品', cover: '/assets/covers/cover-01.svg', certificateId: 'TEST-CERT', fingerprint: 'TEST', feelingProfile: [], interpretation: null, sourceText: '测试内容', listingId: null, createdAt: '2026-10-22', isOwner: true };
const box = (page) => page.getByRole('textbox', { name: '输入你想变成香的内容', exact: true });

async function saved(page, text) {
  await waitForAsync(page, (value) => new Promise((resolve, reject) => {
    const request = indexedDB.open('sunshine-make-drafts', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction('drafts', 'readonly'), read = tx.objectStore('drafts').getAll();
      read.onsuccess = () => resolve(read.result.some((draft) => draft.text === value));
      tx.oncomplete = () => db.close();
    };
  }), text);
}

async function harness(browser, origin, options = {}) {
  const context = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const state = { authenticated: true, makeStatus: 201, makeCalls: [], login: [], register: [], locate: [], logoutCalls: 0, logoutFail: false, paid: false, workerHang: false, ...options };
  const errors = [], unexpected = [];
  context.on('page', (page) => page.on('pageerror', (error) => errors.push(error.message)));
  await context.route('**/*', async (route) => {
    const request = route.request(), url = new URL(request.url()), pathname = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (state.workerHang && pathname.includes('office-worker')) return route.fulfill({ contentType: 'application/javascript', body: 'self.onmessage = () => {};' });
    if (!pathname.startsWith('/api/')) return route.continue();
    let body, status = 200;
    const order = { id: 'order1', orderNumber: 'TEST-ORDER', kind: 'FORMULA', status: state.paid ? 'CONFIRMED' : 'PENDING', statusLabel: state.paid ? '已付款' : '待付款', amount: '9.90', createdAt: '2026-10-22', sourceText: '测试内容', assetId: state.paid ? 'asset1' : null, asset: state.paid ? work : null, ready: true };
    switch (pathname) {
      case '/api/auth/me': body = state.authenticated ? { authenticated: true, user } : { authenticated: false }; break;
      case '/api/auth/config': body = { emailDomains: [], userCount: 0, mailAvailable: true }; break;
      case '/api/auth/login': state.login.push(request.postDataJSON()); state.authenticated = true; body = { user }; break;
      case '/api/auth/register/send-code': body = { ok: true, expiresInMinutes: 10 }; break;
      case '/api/auth/register': state.register.push(request.postDataJSON()); state.authenticated = true; body = { user }; break;
      case '/api/auth/logout': state.logoutCalls += 1; if (state.logoutFail) { status = 503; body = { error: '测试登出失败' }; } else { state.authenticated = false; body = { ok: true }; } break;
      case '/api/app/config': body = { formulaPrice: '9.90', presetCovers: [work.cover] }; break;
      case '/api/app/info': body = Object.fromEntries(['price', 'data', 'help'].map((key) => [key, { title: key, paragraphs: [] }])); break;
      case '/api/survey/status': body = { answered: true }; break;
      case '/api/app/locate': state.locate.push(url.search); body = { ok: true, place: { name: '中国杭州市某街道', city: '杭州', province: '浙江', country: '中国' }, weather: { condition: '晴', temperature: 20, humidity: 40 }, notes: [] }; break;
      case '/api/me/assets': body = { assets: state.paid ? [work] : [] }; break;
      case '/api/me/orders': body = { orders: [order] }; break;
      case '/api/app/make':
        state.makeCalls.push({ requestId: request.headers()['x-idempotency-key'], body: request.postDataJSON() });
        if (state.makeStatus === 'abort') return route.abort();
        status = state.makeStatus; body = status === 201 ? { order } : { error: '测试拒绝或冲突' }; break;
      case '/api/app/orders/order1': body = { order }; break;
      case '/api/app/pay/status': body = { available: true }; break;
      case '/api/app/orders/order1/pay': body = { paymentHtml: state.paymentHtml }; break;
      case '/api/app/orders/order1/pay-query': body = { order }; break;
      case '/api/app/assets/asset1': body = { asset: work }; break;
      default: unexpected.push(pathname); status = 404; body = { error: 'Unmocked API' };
    }
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { context, state, errors, unexpected,
    async close() { await context.close(); assert.deepEqual(errors, [], 'runtime errors'); assert.deepEqual(unexpected, [], 'unmocked API'); },
  };
}

async function authCases(browser, origin) {
  for (const account of ['legacy_username', 'mail@example.test']) {
    const h = await harness(browser, origin, { authenticated: false });
    try {
      const p = await h.context.newPage(); await p.goto(origin + '/app/login');
      await p.locator('input[autocomplete="username"]').fill(account);
      await p.locator('input[type="password"]').fill('test-password');
      await p.locator('button[type="submit"]').click(); await p.waitForURL('**/app/me');
      assert.equal(h.state.login.length, 1); assert.equal(h.state.login[0].email, account);
    } finally { await h.close(); }
  }
  const h = await harness(browser, origin, { authenticated: false });
  try {
    const p = await h.context.newPage(); await p.goto(origin + '/app/login?mode=register');
    const email = p.locator('input[autocomplete="email"]'); await email.fill('legacy_username');
    const passwords = p.locator('input[autocomplete="new-password"]');
    await passwords.nth(0).fill('test-password'); await passwords.nth(1).fill('test-password');
    await p.locator('input[autocomplete="one-time-code"]').fill('123456');
    assert.equal(await email.evaluate((input) => input.checkValidity()), false);
    await p.locator('button[type="submit"]').click(); assert.equal(h.state.register.length, 0);
    await email.fill('new@example.test');
    await p.getByRole('button', { name: '获取验证码', exact: true }).click();
    await p.locator('input[autocomplete="one-time-code"]').fill('123456');
    await p.locator('button[type="submit"]').click(); await p.waitForURL('**/app/me');
    assert.equal(h.state.register.length, 1); assert.equal(h.state.register[0].email, 'new@example.test');
  } finally { await h.close(); }
  console.log('PASS auth: legacy username, email login, invalid/valid registration');
}

async function officeCases(browser, origin) {
  const h = await harness(browser, origin);
  try {
    const p = await h.context.newPage(); await p.goto(origin + '/app/make'); await box(p).fill('文档回归');
    const files = [
      ['normal.docx', zip('word/document.xml', '<w:document><w:p>可读灵感</w:p></w:document>')],
      ['normal.xlsx', zip('xl/sharedStrings.xml', '<sst><si><t>雨后森林</t></si></sst>')],
      ['bomb.docx', zip('word/document.xml', 'X'.repeat(2 * 1024 * 1024))],
      ['lying.docx', zip('word/document.xml', 'X'.repeat(2 * 1024 * 1024), { declaredSize: 32 })],
      ['large.docx', Buffer.alloc(8 * 1024 * 1024 + 1)],
    ];
    await p.locator('input[data-upload="file"]').setInputFiles(files.map(([name, buffer]) => ({ name, buffer, mimeType: 'application/octet-stream' })));
    await p.waitForFunction(() => document.querySelectorAll('.file-list li').length === 5);
    assert.equal(await p.locator('.file-list li').filter({ hasText: '未读取正文' }).count(), 3);
    await p.waitForFunction(() => !document.querySelector('.make-upload')?.disabled);
    const extracted = await p.evaluate(async () => {
      const { addFiles } = await import('/src/lib/attachments.ts');
      const { toPayload } = await import('/src/lib/attachments.ts');
      const blob = new File(['正文测试'], 'test.txt', { type: 'text/plain' });
      const result = await addFiles([], [blob]); return toPayload(result.added)[0].text;
    });
    assert.equal(extracted, '正文测试');
    await p.locator('.file-list li').first().getByRole('button', { name: '移除', exact: true }).click();
    h.state.workerHang = true;
    await p.locator('input[data-upload="file"]').setInputFiles({ name: 'timeout.docx', buffer: zip('word/document.xml', '<w:p>test</w:p>'), mimeType: 'application/octet-stream' });
    await p.locator('.file-list li').filter({ hasText: 'timeout.docx' }).getByText(/超过 3 秒/).waitFor();
    assert.equal(await box(p).isEditable(), true);
  } finally { await h.close(); }
  console.log('PASS office: real workers, docx/xlsx, declared/lying bombs, archive cap, hard timeout');
}

async function locationCases(browser, origin) {
  const h = await harness(browser, origin);
  try {
    const p = await h.context.newPage();
    await p.addInitScript(() => { navigator.geolocation.getCurrentPosition = (_ok, fail) => fail({ code: 1, PERMISSION_DENIED: 1 }); });
    await p.goto(origin + '/app/make'); await box(p).waitFor();
    p.once('dialog', (dialog) => dialog.dismiss());
    await p.getByRole('button', { name: '带入此刻', exact: true }).click();
    await p.getByText(/未启用 IP 估算/).waitFor(); assert.equal(h.state.locate.length, 0);
    p.once('dialog', (dialog) => dialog.accept());
    await p.getByRole('button', { name: '带入此刻', exact: true }).click();
    await p.getByText(/仅为城市级估计/).waitFor(); assert.deepEqual(h.state.locate, ['?byIp=1']);
  } finally { await h.close(); }
  console.log('PASS location: denied IP consent makes no request; approved result is labelled');
}

async function uncertainCases(browser, origin) {
  for (const makeStatus of ['abort', 409]) {
    const h = await harness(browser, origin, { makeStatus });
    try {
      const a = await h.context.newPage(), b = await h.context.newPage();
      for (const p of [a, b]) { await p.goto(origin + '/app/make'); await box(p).fill('订单不确定回归'); }
      await Promise.all([a, b].map((p) => p.getByRole('button', { name: '开始调香 · ¥9.90', exact: true }).click()));
      await a.getByText('上次订单创建结果尚不确定。', { exact: true }).waitFor();
      await b.getByText('上次订单创建结果尚不确定。', { exact: true }).waitFor();
      assert.equal(h.state.makeCalls.length, 1); assert.ok(h.state.makeCalls[0].requestId);
      await a.reload(); await box(a).waitFor();
      assert.equal(await a.getByRole('button', { name: '开始调香 · ¥9.90', exact: true }).isDisabled(), true);
      assert.equal(await a.getByRole('button', { name: /允许重新提交/ }).count(), 0);
      assert.equal(h.state.makeCalls.length, 1);
    } finally { await h.close(); }
  }
  const h = await harness(browser, origin, { makeStatus: 422 });
  try {
    const p = await h.context.newPage(); await p.goto(origin + '/app/make'); await box(p).fill('校验拒绝');
    const submit = p.getByRole('button', { name: '开始调香 · ¥9.90', exact: true }); await submit.click();
    await p.getByText('测试拒绝或冲突', { exact: true }).waitFor();
    assert.equal(await submit.isEnabled(), true);
    assert.equal(h.state.makeCalls.length, 1);
  } finally { await h.close(); }
  console.log('PASS requests: two-tab atomic reservation, lost response/409/reload block, 422 correction');
}

async function sharedCases(browser, origin) {
  const h = await harness(browser, origin);
  try {
    const a = await h.context.newPage(); await a.goto(origin + '/app/make?shared=1');
    await box(a).fill('顾客 A 的隐私草稿'); await saved(a, '顾客 A 的隐私草稿');
    const [b] = await Promise.all([h.context.waitForEvent('page'), a.evaluate(() => window.open('/app/make', '_blank'))]);
    await box(b).waitFor(); assert.equal(await box(b).inputValue(), '');
    assert.notEqual(await a.evaluate(() => sessionStorage.getItem('sunshine-make-tab-session-v2')), await b.evaluate(() => sessionStorage.getItem('sunshine-make-tab-session-v2')));
    await box(b).fill('复制标签的私密草稿'); await saved(b, '复制标签的私密草稿');
    h.state.logoutFail = true;
    await a.getByRole('button', { name: '结束本次使用', exact: true }).click();
    await a.getByText(/测试登出失败/).waitFor(); await b.getByRole('alertdialog').waitFor();
    await waitForAsync(a, () => new Promise((resolve, reject) => {
      const request = indexedDB.open('sunshine-make-drafts', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, tx = db.transaction('drafts', 'readonly'), read = tx.objectStore('drafts').count();
        read.onsuccess = () => resolve(read.result === 0);
        tx.oncomplete = () => db.close();
      };
    }));
    await b.reload(); await b.getByRole('alertdialog').waitFor();
    await b.waitForFunction(() => document.querySelector('.app-shell')?.inert === true);
    assert.equal(await box(b).evaluate((input) => input.closest('.app-shell')?.inert), true, 'locked form container must be inert');
    h.state.logoutFail = false;
    await Promise.all([a.waitForEvent('load'), a.getByRole('button', { name: '安全退出并重新开始', exact: true }).click()]);
    await a.waitForURL('**/app/make?shared=1'); await box(a).waitFor(); assert.equal(await box(a).inputValue(), '');
    await box(a).fill('下一位顾客的新草稿'); await saved(a, '下一位顾客的新草稿');
    const nextSession = await a.evaluate(() => sessionStorage.getItem('sunshine-make-tab-session-v2'));
    await b.evaluate(async () => { const lib = await import('/src/lib/make-draft.ts'); await lib.clearMakeDraft({ allSessions: true }); });
    await saved(a, '下一位顾客的新草稿');
    await a.reload(); await box(a).waitFor();
    assert.equal(await a.evaluate(() => sessionStorage.getItem('sunshine-make-tab-session-v2')), nextSession, 'reload must retain the document session');
    assert.equal(await box(a).inputValue(), '下一位顾客的新草稿');
    assert.equal(await a.getByRole('alertdialog').count(), 0);
  } finally { await h.close(); }
  console.log('PASS shared device: opener clone lease, all-tab lock, failed logout/reload lock, full clear, stale cleanup preserves new visitor');
}

async function paymentCases(browser, origin) {
  const html = '<form method="post" action="https://openapi-sandbox.dl.alipaydev.com/gateway.do"><input type="hidden" name="app_id" value="test-app"><input type="hidden" name="sign" value="test-sign"></form><script>window.__unsafe = true;</script>';
  const h = await harness(browser, origin, { paymentHtml: html });
  try {
    const p = await h.context.newPage();
    await p.addInitScript(() => { HTMLFormElement.prototype.submit = function () { window.__submitted = { action: this.action, method: this.method, fields: [...this.elements].map((field) => [field.name, field.value]) }; }; });
    await p.goto(origin + '/app/make'); await box(p).fill('成功建单回归');
    await p.getByRole('button', { name: '开始调香 · ¥9.90', exact: true }).click(); await p.waitForURL('**/app/order/order1');
    await p.getByRole('button', { name: '支付宝支付 ¥9.90', exact: true }).click();
    await p.waitForFunction(() => Boolean(window.__submitted));
    const result = await p.evaluate(() => ({ submitted: window.__submitted, unsafe: window.__unsafe }));
    assert.equal(result.unsafe, undefined); assert.equal(result.submitted.method, 'post');
    assert.equal(result.submitted.action, 'https://openapi-sandbox.dl.alipaydev.com/gateway.do'); assert.equal(result.submitted.fields.length, 2);
    h.state.paid = true; await p.reload(); await p.waitForURL('**/app/asset/asset1');
    await p.getByRole('heading', { name: work.name, exact: true }).waitFor();
    await p.goto(origin + '/app/me'); await p.getByRole('button', { name: new RegExp(work.name) }).click();
    await p.getByRole('heading', { name: work.name, exact: true }).waitFor();
  } finally { await h.close(); }
  const bad = await harness(browser, origin, { paymentHtml: html.replace('openapi-sandbox.dl.alipaydev.com', 'alipay.com.evil.test') });
  try {
    const p = await bad.context.newPage(); await p.goto(origin + '/app/order/order1');
    await p.getByRole('button', { name: '支付宝支付 ¥9.90', exact: true }).click();
    await p.getByText('支付目标校验失败，请勿继续付款', { exact: true }).waitFor();
    assert.equal(await p.locator('#sunshine-pay-form form').count(), 0);
    await p.waitForResponse((response) => new URL(response.url()).pathname === '/api/app/orders/order1');
    assert.equal(await p.getByRole('alert').textContent(), '支付目标校验失败，请勿继续付款');
  } finally { await bad.close(); }
  console.log('PASS simulated payment UI: safe sandbox form, no script execution, hostile host rejection, paid return and work reopen (no real payment)');
}

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' });
  let browser;
  try {
    await server.listen(); const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { channel: process.env.SUNSHINE_BROWSER_CHANNEL || 'msedge' } : {}) });
    console.log('Browser: ' + browser.version() + '; all business APIs are isolated test fixtures.');
    const selected = process.env.SUNSHINE_REVIEW_CASES?.split(',');
    for (const run of [authCases, officeCases, locationCases, uncertainCases, sharedCases, paymentCases]) {
      if (!selected || selected.includes(run.name)) await run(browser, origin);
    }
  } finally { if (browser) await browser.close(); await server.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
