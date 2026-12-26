#!/usr/bin/env node
/**
 * Screenshots and play-throughs of the UI dev page (ui-dev.html), which runs
 * the whole game with no 3D world.
 *
 *   npx vite --port 5199 &                         the dev server must be running
 *   node src/ui/__shots__/shots.mjs                every shot, desktop and phone, into shots/ui/
 *   node src/ui/__shots__/shots.mjs --out review/phase3-ui
 *   node src/ui/__shots__/shots.mjs --only ledger,banknote --sizes phone
 *   node src/ui/__shots__/shots.mjs --play         play night 1 twice (talkative, silent) and test reload
 *   node src/ui/__shots__/shots.mjs --url http://localhost:5199
 */
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const argv = process.argv.slice(2);
const arg = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const BASE = arg('--url', 'http://localhost:5199');
const OUT = resolve(root, arg('--out', 'shots/ui'));
const ONLY = arg('--only', null)?.split(',') ?? null;
const SIZES = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  small: { width: 320, height: 568, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  landscape: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const sizes = arg('--sizes', 'desktop,phone').split(',');

const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].filter(Boolean).find((p) => existsSync(p));
if (!chrome) throw new Error('Chrome not found. Set CHROME_PATH.');
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** In the page: play until `until(game)` is true. `policy` picks a choice. */
async function drive(page, untilSrc, policy = 'talk', maxMs = 90_000) {
  const result = await page.evaluate(
    async (untilSrc, policy, maxMs) => {
      const game = window.__game;
      const until = new Function('game', 'ui', `return (${untilSrc});`);
      const order = (set) => [...set.choices.filter((c) => c.kind !== 'silence'), ...set.choices.filter((c) => c.kind === 'silence')];
      const pick = (set) => {
        const shown = order(set);
        if (policy === 'silent') {
          if (set.kind === 'hotspots') return shown.find((c) => c.id === 'bell') ?? shown[0];
          if (set.kind === 'marks') return shown.find((c) => c.id === 'none') ?? shown[0];
          return shown.find((c) => c.kind === 'silence') ?? shown[0];
        }
        if (set.kind === 'hotspots') return shown.find((c) => c.id !== 'bell') ?? shown[0];
        if (set.kind === 'marks') return shown.find((c) => c.id === 'girl') ?? shown[0];
        return shown.find((c) => c.kind !== 'silence') ?? shown[0];
      };
      game.setHold('shot', false);
      const t0 = performance.now();
      for (;;) {
        if (until(game, window.__ui)) {
          // Hold what is on screen long enough to photograph it (a ledger slip passes by itself).
          game.setHold('shot', true);
          return 'ok';
        }
        if (performance.now() - t0 > maxMs) return `timeout in ${game.screen}/${game.phase}: ${game.currentLine?.line.text ?? game.currentChoices?.kind ?? '-'}`;
        if (game.screen === 'playing') {
          const set = game.currentChoices;
          if (set) {
            if (set.kind === 'marks') window.__ui.closeLedger();
            game.choose(pick(set).index);
          } else game.advance();
        }
        await new Promise((r) => setTimeout(r, 12));
      }
    },
    untilSrc,
    policy,
    maxMs,
  );
  if (result !== 'ok') throw new Error(`drive(${untilSrc}): ${result}`);
}

const lineIs = (text) => `game.currentLine && game.currentLine.line.text.startsWith(${JSON.stringify(text)})`;

async function open(browser, size, query = 'mem=1&speed=30') {
  const page = await browser.newPage();
  await page.setViewport(SIZES[size]);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${BASE}/ui-dev.html?${query}${size !== 'desktop' ? '&touch=1' : ''}`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => window.__game && document.querySelector('.lf-start'), { timeout: 20_000 });
  page.errors = errors;
  return page;
}

async function snap(page, name, size) {
  await sleep(450); // let entrance animations finish
  const file = resolve(OUT, `${name}.${size}.png`);
  await page.screenshot({ path: file });
  if (page.errors.length) throw new Error(`${name}.${size}: page errors:\n${page.errors.join('\n')}`);
  console.log(`  ${name}.${size}.png`);
}

const begin = async (page) => {
  await page.click('[data-act="begin"]');
  await page.waitForFunction(() => window.__game.screen === 'playing');
};

/** Each shot: [name, async (browser, size) => page]. */
const SHOTS = {
  '01-start-empty': async (b, s) => open(b, s),
  '02-start-storage-blocked': async (b, s) => open(b, s, 'blocked=1&speed=30'),
  '03-start-with-saves': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, "game.screen === 'nextcard'");
    await page.click('[data-act="stop"]');
    await page.waitForFunction(() => window.__game.screen === 'menu');
    return page;
  },
  '04-saves': async (b, s) => {
    const page = await SHOTS['03-start-with-saves'](b, s);
    await page.evaluate(async () => {
      await window.__game.startReplay(0, 1);
      window.__game.skipRecap();
      await new Promise((r) => setTimeout(r, 400));
      window.__game.quitToMenu();
    });
    await page.click('[data-act="saves"]');
    return page;
  },
  '05-replay': async (b, s) => {
    const page = await SHOTS['03-start-with-saves'](b, s);
    await page.click('[data-act="replay"]');
    return page;
  },
  '06-another-device': async (b, s) => {
    const page = await SHOTS['03-start-with-saves'](b, s);
    await page.click('[data-act="transfer"]');
    await page.waitForFunction(() => document.querySelector('[data-code="out"]')?.value.length > 20);
    return page;
  },
  '07-title-card': async (b, s) => {
    const page = await open(b, s, 'mem=1&speed=1');
    await begin(page);
    await page.evaluate(() => window.__game.skipRecap());
    await page.waitForSelector('.lf-card:not([hidden]) h1');
    return page;
  },
  '08-radio-line': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, lineIs('Eleven thirty-five'));
    return page;
  },
  '09-jetty': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, "game.currentChoices && game.currentChoices.kind === 'hotspots'");
    return page;
  },
  '10-reply-choices': async (b, s) => {
    const page = await SHOTS['09-jetty'](b, s);
    await page.evaluate(() => window.__game.pickHotspot('risi'));
    await drive(page, "game.currentChoices && game.currentChoices.kind === 'replies'");
    return page;
  },
  '11-reply-choices-timed': async (b, s) => {
    const page = await open(b, s, 'mem=1&speed=1');
    await begin(page);
    await page.evaluate(() => {
      window.__game.applySettings({ lineAdvance: 'timed' });
      window.__game.timeScale = 0.02;
      window.__game.skipRecap();
    });
    await drive(page, "game.currentChoices && game.currentChoices.kind === 'hotspots'");
    await page.evaluate(() => {
      window.__game.setHold('shot', false);
      window.__game.timeScale = 1; // real time from here, so the bar under "Say nothing" is caught part-way
      window.__game.pickHotspot('dauda');
    });
    await page.waitForFunction(() => window.__game.currentLine || window.__game.currentChoices?.kind === 'replies');
    await page.evaluate(() => (window.__game.timeScale = 1));
    await page.waitForFunction(() => window.__game.currentChoices?.kind === 'replies', { timeout: 30_000 });
    await sleep(2500);
    return page;
  },
  '12-ledger-slip': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, lineIs('M. Risi. One ticket'));
    return page;
  },
  '13-crossing-line': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, lineIs('Twenty-six years'));
    return page;
  },
  '14-lost-line': async (b, s) => {
    const page = await open(b, s, 'mem=1&speed=30&rough=1');
    await begin(page);
    await drive(page, 'game.currentLine && game.currentLine.line.lost');
    return page;
  },
  '15-sound-caption': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, lineIs('Who is whistling'));
    return page;
  },
  '16-ledger-fares': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, lineIs('Twenty-six years'));
    await page.keyboard.press('Tab');
    await page.waitForSelector('.lf-ledger:not([hidden])');
    return page;
  },
  '17-ledger-objects': async (b, s) => {
    const page = await SHOTS['16-ledger-fares'](b, s);
    await page.click('[data-tab="objects"]');
    return page;
  },
  '18-ledger-clues': async (b, s) => {
    const page = await SHOTS['16-ledger-fares'](b, s);
    await page.click('[data-tab="clues"]');
    return page;
  },
  '19-banknote': async (b, s) => {
    const page = await SHOTS['17-ledger-objects'](b, s);
    await page.click('[data-item="banknote"]');
    await page.waitForSelector('.lf-viewer');
    await sleep(900);
    return page;
  },
  '20-banknote-back': async (b, s) => {
    const page = await SHOTS['19-banknote'](b, s);
    await page.evaluate(() => window.__ui.viewer().setView({ yaw: Math.PI - 0.5, pitch: 0.25 }));
    return page;
  },
  '21-banknote-year': async (b, s) => {
    const page = await SHOTS['19-banknote'](b, s);
    await page.click('[data-act="look"]');
    await page.waitForFunction(() => window.__game.globals().clue_note_date === true, { timeout: 8000 });
    await sleep(500);
    return page;
  },
  '22-fog-mark': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, "game.currentChoices && game.currentChoices.kind === 'marks'");
    await page.waitForSelector('.lf-ledger:not([hidden]) .lf-markbox');
    return page;
  },
  '23-fog-mark-chosen': async (b, s) => {
    const page = await SHOTS['22-fog-mark'](b, s);
    await page.click('[data-mark="girl"]');
    return page;
  },
  '24-fog-ledger-closed': async (b, s) => {
    const page = await SHOTS['22-fog-mark'](b, s);
    await page.keyboard.press('Escape');
    return page;
  },
  '25-dawn-choice': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, "game.currentChoices && game.currentChoices.kind === 'dawn'");
    return page;
  },
  '26-last-beat': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, lineIs('One fare too many'));
    return page;
  },
  '27-next-night-card': async (b, s) => {
    const page = await open(b, s);
    await begin(page);
    await drive(page, "game.screen === 'nextcard'");
    return page;
  },
  '28-ledger-past-nights': async (b, s) => {
    const page = await SHOTS['27-next-night-card'](b, s);
    await page.evaluate(() => window.__ui.openLedger('nights'));
    return page;
  },
  '29-settings-small': async (b, s) => {
    const page = await SHOTS['13-crossing-line'](b, s);
    await page.evaluate(() => {
      window.__game.applySettings({ textSize: 'small' });
      window.__ui.openSettings();
    });
    return page;
  },
  '30-settings-large': async (b, s) => {
    const page = await SHOTS['13-crossing-line'](b, s);
    await page.evaluate(() => {
      window.__game.applySettings({ textSize: 'large' });
      window.__ui.openSettings();
    });
    return page;
  },
  '31-choices-large-text': async (b, s) => {
    const page = await SHOTS['10-reply-choices'](b, s);
    await page.evaluate(() => window.__game.applySettings({ textSize: 'large' }));
    return page;
  },
  '32-choices-small-text': async (b, s) => {
    const page = await SHOTS['10-reply-choices'](b, s);
    await page.evaluate(() => window.__game.applySettings({ textSize: 'small' }));
    return page;
  },
  '33-log': async (b, s) => {
    const page = await SHOTS['13-crossing-line'](b, s);
    await page.evaluate(() => window.__ui.openLog());
    return page;
  },
  '34-pause': async (b, s) => {
    const page = await SHOTS['13-crossing-line'](b, s);
    await page.keyboard.press('Escape');
    return page;
  },
  '35-described-mode': async (b, s) => {
    const page = await open(b, s, 'mem=1&speed=30&describe=1');
    await begin(page);
    await drive(page, lineIs('Stiff rubber boots'));
    return page;
  },
  '36-fog-mark-large-text': async (b, s) => {
    const page = await SHOTS['22-fog-mark'](b, s);
    await page.evaluate(() => window.__game.applySettings({ textSize: 'large' }));
    return page;
  },
};

async function shots(browser) {
  for (const [name, make] of Object.entries(SHOTS)) {
    if (ONLY && !ONLY.some((o) => name.includes(o))) continue;
    for (const size of sizes) {
      // Other work on the repo can make Vite reload the page mid-shot; try again when it does.
      for (let attempt = 1; ; attempt++) {
        try {
          const page = await make(browser, size);
          await snap(page, name, size);
          await page.close();
          break;
        } catch (err) {
          if (attempt >= 4 || !/context was destroyed|detached|Target closed/i.test(String(err))) throw err;
          await sleep(1500);
        }
      }
    }
  }
}

/** Night 1 from start to finish, as a player would see it, then a reload in the middle. */
async function play(browser) {
  for (const policy of ['talk', 'silent']) {
    const context = await browser.createBrowserContext();
    const page = await open(context, 'desktop', 'speed=25');
    const t0 = Date.now();
    await begin(page);
    await drive(page, "game.screen === 'nextcard'", policy, 180_000);
    const card = await page.evaluate(() => ({ next: window.__game.nextCard, h1: document.querySelector('.lf-next h1')?.textContent, mark: window.__game.markOf(1), lines: window.__game.log.length }));
    if (card.h1 !== 'Smoke') throw new Error(`${policy}: expected the Smoke card, got ${JSON.stringify(card)}`);
    console.log(`  play (${policy}): reached "${card.h1}" in ${((Date.now() - t0) / 1000).toFixed(1)} s; mark=${card.mark}; next night available=${card.next.available}; errors=${page.errors.length}`);
    if (page.errors.length) throw new Error(page.errors.join('\n'));
    await context.close();
  }

  // Reload in the middle of the crossing: the same line must come back.
  const context = await browser.createBrowserContext();
  let page = await open(context, 'desktop', 'speed=25');
  await begin(page);
  await drive(page, lineIs('Listen to that. Twenty-two years'));
  const before = await page.evaluate(() => ({ line: window.__game.currentLine.line.text, clock: window.__game.scene.clock, route: window.__game.scene.route, ledger: window.__game.ledgerLog.length, log: window.__game.log.length }));
  await sleep(300);
  await page.close(); // closing the tab writes the autosave (pagehide)
  page = await open(context, 'desktop', 'speed=1');
  const cont = await page.evaluate(() => document.querySelector('[data-act="continue"] strong')?.textContent);
  const t0 = Date.now();
  await page.click('[data-act="continue"]');
  await page.waitForFunction(() => window.__game.currentLine, { timeout: 15_000 });
  const after = await page.evaluate(() => ({ line: window.__game.currentLine.line.text, clock: window.__game.scene.clock, route: window.__game.scene.route, ledger: window.__game.ledgerLog.length, log: window.__game.log.length }));
  console.log(`  reload: start screen offered "${cont}"; before="${before.line}" after="${after.line}" (${Date.now() - t0} ms to the line)`);
  if (after.line !== before.line || after.clock !== before.clock || after.route !== before.route || after.ledger !== before.ledger) throw new Error(`reload did not resume in place: ${JSON.stringify({ before, after })}`);
  await snap(page, '40-after-reload', 'desktop');
  // And it still reaches the end from there.
  await page.evaluate(() => (window.__game.timeScale = 1 / 25));
  await drive(page, "game.screen === 'nextcard'", 'talk', 180_000);
  console.log('  reload: played on to the Smoke card');
  await context.close();
}

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-first-run', '--hide-scrollbars'] });
try {
  if (argv.includes('--play')) await play(browser);
  else await shots(browser);
} finally {
  await browser.close();
}
