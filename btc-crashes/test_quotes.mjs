// Mock the three ticker hosts and check the label that each source is allowed to show.
// Run: NODE_PATH=/tmp/node_modules node btc-crashes/test_quotes.mjs
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('/tmp/node_modules/playwright/index.js');
const { chromium } = require('playwright');

const root = fileURLToPath(new URL('.', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.csv': 'text/csv', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const path = normalize(join(root, rel));
  if (!path.startsWith(root)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(path.endsWith('/') ? path + 'index.html' : path);
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch (error) {
    res.writeHead(404);
    res.end(String(error));
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port + '/';

const binanceQuote = {
  lastPrice: '45000.00',
  lowPrice: '42000.00',
  priceChangePercent: '0.00',
  closeTime: Date.parse('2026-12-05T04:00:00Z')
};
const krakenQuote = {
  error: [],
  result: { XXBTZUSD: { c: ['44000.0', '1'], o: '40000.0', l: ['43000.0', '42000.0'] } }
};
const krakenZero = {
  error: [],
  result: { XXBTZUSD: { c: ['40000.0', '1'], o: '40000.0', l: ['39000.0', '38000.0'] } }
};
const coinbaseQuote = { data: { amount: '43000.00', currency: 'USD' } };

async function install(page, plan) {
  const hits = { binance: 0, kraken: 0, coinbase: 0 };
  page.on('pageerror', error => hits.errors = (hits.errors || []).concat(error.message));
  await page.route('**/*', route => {
    const host = new URL(route.request().url()).host;
    const key = host.includes('binance') ? 'binance' : host.includes('kraken') ? 'kraken' : host.includes('coinbase') ? 'coinbase' : '';
    if (!key) return route.continue();
    hits[key] += 1;
    const action = plan[key];
    if (action === 'abort') return route.abort('failed');
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(action) });
  });
  return hits;
}

async function open(plan) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const hits = await install(page, plan);
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => {
    const facts = document.getElementById('facts');
    const meta = document.getElementById('liveMeta');
    return facts && facts.textContent.includes('本轮最大日线收盘回撤') && meta && !meta.textContent.includes('载入中');
  }, null, { timeout: 15000 });
  return { browser, page, hits };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function read(page) {
  return page.evaluate(() => {
    const change = document.querySelector('[data-change-kind]');
    const button = document.getElementById('obo-nav')?.shadowRoot?.querySelector('button.btn');
    const buttonBox = button ? button.getBoundingClientRect() : null;
    const covered = [];
    if (buttonBox) {
      document.querySelectorAll('h1, h2, p, .k, .n, .live-line, #currentPrice, #liveMeta').forEach(el => {
        const box = el.getBoundingClientRect();
        const width = Math.min(box.right, buttonBox.right) - Math.max(box.left, buttonBox.left);
        const height = Math.min(box.bottom, buttonBox.bottom) - Math.max(box.top, buttonBox.top);
        if (width > 8 && height > 8) covered.push(el.textContent.trim().slice(0, 80));
      });
    }
    return {
      meta: document.getElementById('liveMeta').textContent,
      price: document.getElementById('currentPrice').textContent,
      lines: document.getElementById('liveLines').innerText,
      kind: change ? change.getAttribute('data-change-kind') : '',
      change: change ? change.textContent : '',
      facts: document.getElementById('facts').innerText,
      ladder: document.getElementById('zonesLadder') ? document.getElementById('zonesLadder').innerText : '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      covered
    };
  });
}

async function shot(page, name) {
  await page.locator('#liveBox').scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const covered = await page.evaluate(() => {
    const button = document.getElementById('obo-nav')?.shadowRoot?.querySelector('button.btn');
    if (!button) return ['button missing'];
    const buttonBox = button.getBoundingClientRect();
    const hits = [];
    document.querySelectorAll('#liveBox, #liveBox *').forEach(el => {
      const box = el.getBoundingClientRect();
      const width = Math.min(box.right, buttonBox.right) - Math.max(box.left, buttonBox.left);
      const height = Math.min(box.bottom, buttonBox.bottom) - Math.max(box.top, buttonBox.top);
      const text = el.childNodes.length && [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim());
      if (text && width > 8 && height > 8) hits.push(el.textContent.trim().slice(0, 60));
    });
    return hits;
  });
  console.log('ORANGE on ticker', name, covered.length ? covered : 'no overlap');
  await page.screenshot({ path: '/opt/cursor/artifacts/' + name });
}

const browser0 = await chromium.launch({ headless: true });
await browser0.close();

// 1. Binance answers, including a real 0% change.
{
  const { browser, page, hits } = await open({ binance: binanceQuote, kraken: 'abort', coinbase: 'abort' });
  try {
    let view = await read(page);
    assert(hits.binance === 1 && hits.kraken === 0 && hits.coinbase === 0, 'binance was not the only ticker request ' + JSON.stringify(hits));
    assert(view.meta.includes('Binance') && view.meta.includes('BTCUSDT') && view.meta.includes('USDT'), view.meta);
    assert(view.meta.includes('2026-12-05T04:00:00Z') && !view.meta.includes('收到时间'), view.meta);
    assert(view.kind === 'rolling_24h' && view.change === '滚动 24 小时涨跌 0.00%', view.change);
    assert(!view.lines.includes('UTC 今日涨跌'), view.lines);
    assert(view.price === '$45,000.00', view.price);
    assert(view.facts.includes('-63.5%') && view.ladder.includes('收盘高点'), 'history missing');
    assert(view.overflow === 0, 'overflow ' + view.overflow);
    console.log('ORANGE binance', view.covered.length ? view.covered : 'no overlap');
    await shot(page, 'r4-binance-390.png');
    await page.click('[data-lang-btn="en"]');
    view = await read(page);
    assert(view.kind === 'rolling_24h' && view.change === '24h rolling change 0.00%', view.change);
    assert(view.meta.includes('Binance') && view.meta.includes('BTCUSDT') && view.meta.includes('quote USDT'), view.meta);
    assert(view.facts.includes('This cycle'), view.facts.slice(0, 40));
    await page.click('[data-lang-btn="zh"]');
    view = await read(page);
    assert(view.change === '滚动 24 小时涨跌 0.00%', view.change);
    console.log('ok binance 0.00%');
  } finally {
    await browser.close();
  }
}

// 2. Binance fails, Kraken's UTC-day open supplies the change.
{
  const { browser, page, hits } = await open({ binance: 'abort', kraken: krakenQuote, coinbase: 'abort' });
  try {
    let view = await read(page);
    assert(hits.binance === 1 && hits.kraken === 1 && hits.coinbase === 0, JSON.stringify(hits));
    assert(view.meta.includes('Kraken') && view.meta.includes('XBTUSD') && view.meta.includes('USD'), view.meta);
    assert(view.meta.includes('收到时间'), view.meta);
    assert(view.kind === 'utc_today' && view.change === 'UTC 今日涨跌 +10.00%', view.change);
    assert(!view.lines.includes('滚动 24 小时涨跌'), view.lines);
    assert(view.lines.includes('滚动 24 小时最低价 $42,000.00'), view.lines);
    assert(view.overflow === 0, 'overflow ' + view.overflow);
    await shot(page, 'r4-kraken-390.png');
    console.log('ORANGE kraken zh', view.covered.length ? view.covered : 'no overlap');
    await page.click('[data-lang-btn="en"]');
    view = await read(page);
    assert(view.change === 'Change since 00:00 UTC +10.00%', view.change);
    assert(!view.lines.includes('24h rolling change'), view.lines);
    assert(view.meta.includes('Kraken') && view.meta.includes('(received)'), view.meta);
    console.log('ORANGE kraken', view.covered.length ? view.covered : 'no overlap');
    console.log('ok kraken utc day');
  } finally {
    await browser.close();
  }
}

// Kraken can also be a real zero. It must stay visible and keep the UTC label.
{
  const { browser, page } = await open({ binance: 'abort', kraken: krakenZero, coinbase: 'abort' });
  try {
    let view = await read(page);
    assert(view.kind === 'utc_today' && view.change === 'UTC 今日涨跌 0.00%', view.change);
    await page.click('[data-lang-btn="en"]');
    view = await read(page);
    assert(view.change === 'Change since 00:00 UTC 0.00%', view.change);
    console.log('ok kraken 0.00%');
  } finally {
    await browser.close();
  }
}

// 3. Only Coinbase's spot price. No change row at all.
{
  const { browser, page, hits } = await open({ binance: 'abort', kraken: 'abort', coinbase: coinbaseQuote });
  try {
    let view = await read(page);
    assert(hits.coinbase === 1, JSON.stringify(hits));
    assert(view.meta.includes('Coinbase') && view.meta.includes('BTC-USD') && view.meta.includes('USD'), view.meta);
    assert(view.meta.includes('收到时间'), view.meta);
    assert(view.kind === '' && view.change === '', 'coinbase showed a change: ' + view.change);
    assert(!view.lines.includes('涨跌') && !view.lines.includes('rolling change') && !view.lines.includes('Change since'), view.lines);
    assert(!view.lines.includes('0.00%') && !view.lines.includes('—%'), view.lines);
    assert(view.price === '$43,000.00', view.price);
    assert(view.lines.includes('没有 24 小时最低价'), view.lines);
    assert(view.facts.includes('-63.5%') && view.ladder.includes('收盘高点'), 'history missing');
    assert(view.overflow === 0, 'overflow ' + view.overflow);
    await shot(page, 'r4-coinbase-390.png');
    console.log('ORANGE coinbase zh', view.covered.length ? view.covered : 'no overlap');
    await page.click('[data-lang-btn="en"]');
    view = await read(page);
    assert(view.change === '' && !view.lines.includes('rolling') && !view.lines.includes('0.00%'), view.lines);
    assert(view.meta.includes('Coinbase') && view.meta.includes('(received)'), view.meta);
    console.log('ORANGE coinbase', view.covered.length ? view.covered : 'no overlap');
    console.log('ok coinbase spot only');
  } finally {
    await browser.close();
  }
}

// 4. Every ticker fails. History, the ladder, and a chart still render.
{
  const { browser, page, hits } = await open({ binance: 'abort', kraken: 'abort', coinbase: 'abort' });
  try {
    let view = await read(page);
    assert(hits.binance === 1 && hits.kraken === 1 && hits.coinbase === 1, JSON.stringify(hits));
    assert(view.meta.includes('行情暂无数据') && view.price === '暂无数据', view.meta + ' ' + view.price);
    assert(view.lines.includes('都没有返回可用报价') && view.lines.includes('不显示涨跌幅'), view.lines);
    assert(!view.lines.includes('0.00%') && !view.lines.includes('$'), view.lines);
    assert(view.facts.includes('本轮最大日线收盘回撤') && view.facts.includes('-63.5%'), view.facts.slice(0, 80));
    assert(view.ladder.includes('200 周均线') && view.ladder.includes('收盘高点'), 'ladder missing');
    assert(view.overflow === 0, 'overflow ' + view.overflow);
    await shot(page, 'r4-offline-390.png');
    console.log('ORANGE offline zh', view.covered.length ? view.covered : 'no overlap');
    await page.locator('#price').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const canvas = document.getElementById('priceChart');
      if (!canvas || canvas.width < 10) return false;
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let ink = 0;
      for (let i = 3; i < data.length; i += 64) if (data[i] > 0) ink += 1;
      return ink > 50;
    }, null, { timeout: 20000 });
    await page.click('[data-lang-btn="en"]');
    view = await read(page);
    assert(view.meta.includes('Ticker unavailable') && view.price === 'No data', view.meta);
    assert(view.lines.includes('returned no usable quote'), view.lines);
    assert(view.facts.includes('This cycle') && view.ladder.includes('200-week'), 'english history missing');
    const ink = await page.evaluate(() => {
      const canvas = document.getElementById('priceChart');
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let n = 0;
      for (let i = 3; i < data.length; i += 64) if (data[i] > 0) n += 1;
      return n;
    });
    assert(ink > 50, 'chart ink ' + ink);
    console.log('ORANGE offline', view.covered.length ? view.covered : 'no overlap');
    if (hits.errors) throw new Error(hits.errors.join('\n'));
    console.log('ok all tickers failed, history still rendered, chart ink', ink);
  } finally {
    await browser.close();
  }
}

server.close();
console.log('ok');
