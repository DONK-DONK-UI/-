'use strict';
const { setTimeout: delay } = require('node:timers/promises');

// waitForFunction treats a returned Promise as truthy before its boolean resolves.
async function waitForAsync(page, predicate, arg, timeout = 10000) {
  const deadline = Date.now() + timeout;
  do {
    if (await page.evaluate(predicate, arg)) return;
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error('Asynchronous browser condition did not become true within ' + timeout + 'ms');
}
module.exports = { waitForAsync };
