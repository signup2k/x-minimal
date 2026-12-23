// Offline regressions for the built extension. Run bun run build && bun tests/posts.ts.
// All navigations, including external links, are intercepted in a temporary profile.
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { DEFAULTS, KEY, type Settings } from '../lib/settings';

const ext = resolve(import.meta.dir, '..', process.env.EXT_DIR ?? '.output/chrome-mv3');
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true, viewport: { width: 1260, height: 850 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const video = 'https://www.youtube.com/watch?v=ExampleAB12';
const source = 'https://t.co/ExampleABC';

function fixture(classic: boolean, dark: boolean) {
  const body = classic ? 'data-testid="tweetText"' : 'class="whitespace-pre-wrap" dir="auto"';
  const row = (id: number, content: string, author = 'Author', query = '') => {
    const head = classic
      ? `<div data-testid="User-Name"><a href="/${author}"><span>${author}</span></a><span>@${author}</span></div>`
      : `<div class="x-middot-group"><a href="/${author}"><span>${author}</span></a><span>@${author}</span></div>`;
    const post = `<article data-testid="tweet">
      ${head}
      <a href="/${author}/status/${id}${query}"><time datetime="2026-11-09T10:39:00.000Z">1h</time></a>${content}
    </article>`;
    return classic
      ? `<div data-testid="cellInnerDiv"><div id="row${id}" class="r-j5o65s r-qklmqi">${post}</div></div>`
      : `<li id="row${id}" data-navigation-stop class="border-b">${post}</li>`;
  };
  // A separate user stylesheet can hide the entire preview, including its only anchor.
  const cards = classic ? `
    <div id="player"></div>
    <div><div data-testid="card.wrapper"><div data-testid="card.layoutLarge.media" style="display:none!important">
      <a href="${source}" aria-label="example.com A title"><div></div><div>A title</div></a>
    </div></div><div><div><a id="source" href="${source}" target="_blank">From example.com</a></div></div></div>` : '';
  const quote = classic ? `<div role="link" tabindex="0"><div><div data-testid="User-Name">Jane</div>
    <div ${body} id="quote">VENTE À PARIS $100 #1</div></div></div>`
    : `<article><div ${body} id="quote">VENTE À PARIS $100 #1</div></article>`;
  const posts = row(1, `<div ${body} id="normal"><span>Read about NASA and iOS.</span> <a id="inline" target="_blank" href="${source}">example.com/AbC</a></div>${cards}`, 'Author', '?s=20&t=track123') +
    row(2, `<div ${body} id="caps"><span>HELLO WORLD 123!</span> <a href="/Ada">@Ada</a></div>`, 'Author') +
    row(3, `<div ${body} id="caseless">今天的 AI 很有趣 🎈</div>${quote}`, 'OtherUser') +
    row(4, `<div ${body} id="inlinecode">RUN \`fetchNASA\` NOW</div>`, 'OtherUser') +
    row(5, `<div ${body} id="codepost">Snippet with spoiler:\n\`\`\`ts\nconst answer = 42;\n\`\`\`</div>`, 'OtherUser');
  const timeline = `<div style="position:sticky;top:0"><div><h2 role="heading">Posts</h2></div></div>${posts}`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><style>main, main > div { margin-inline: auto } * { box-sizing: border-box }</style><body style="background-color:${dark ? 'rgb(0,0,0)' : 'rgb(255,255,255)'}">
    ${classic ? `<div id="react-root"><main role="main"><div><div data-testid="primaryColumn">${timeline}</div></div></main></div>`
      : `<div><main>${timeline}</main></div>`}</body></html>`;
}

try {
  const worker = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
  const page = ctx.pages()[0] ?? await ctx.newPage();
  ctx.setDefaultTimeout(4500);
  await ctx.addCookies([{ url: 'https://x.com', name: 'twid', value: 'fixture' }]);
  let html = '';
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url());
    const post = url.hostname === 'x.com' && !url.pathname.startsWith('/i/cards-frame/');
    return route.fulfill({ contentType: 'text/html', body: post ? html : 'External page' });
  });
  const settings = async (override: Partial<Settings>) =>
    worker.evaluate(([key, settings]) => chrome.storage.local.set({ [key]: settings }), [KEY, { ...DEFAULTS, translate: false, ...override }] as const);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://x.com' });
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const paletteCmd = async (text: string) => {
    await page.keyboard.press(`${mod}+k`);
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  };
  const readClip = () => page.evaluate(() => navigator.clipboard.readText());
  const clickLink = async (selector: string, url: string) => {
    await page.locator(selector).waitFor({ state: 'visible' });
    const [popup] = await Promise.all([ctx.waitForEvent('page'), page.locator(selector).click()]);
    await popup.waitForURL(url);
    await popup.close();
  };
  for (const classic of [true, false]) for (const status of [false, true]) {
    const dark = classic === status;
    const config = { ground: dark ? 'ink' : 'paper', links: status ? 'line' : 'card', density: status ? 'compact' : 'airy' } as const;
    await page.goto('about:blank');
    await settings(config);
    html = fixture(classic, dark);
    await page.goto('https://x.com/' + (status ? 'Author/status/1' : 'home'));
    await page.waitForSelector(`html[data-rx][data-rx-ready][data-rx-app="${classic ? 'classic' : 'next'}"][data-theme="${dark ? 'dark' : 'light'}"]`);
    assert.equal(await page.locator('#normal').innerText(), 'Read about NASA and iOS. example.com/AbC');
    assert.equal(await page.locator('#caps').innerText(), 'hello world 123! @Ada');
    assert.equal(await page.locator('#caps').textContent(), 'HELLO WORLD 123! @Ada');
    assert.equal(await page.locator('#caseless').evaluate(e => getComputedStyle(e).textTransform), 'none');
    assert.equal(await page.locator('#quote').innerText(), 'vente à paris $100 #1');
    assert.equal(await page.locator('#row4 [data-rx-codecopy]').innerText(), 'run fetchNASA now');
    // Fenced code blocks format on both classic and next, with one-click copy.
    const copyBtn = page.locator('#row5 [data-rx-pre] [data-rx-codecopy-btn]');
    await copyBtn.waitFor({ state: 'attached' });
    await page.locator('#row5 [data-rx-pre]').hover();
    await copyBtn.click();
    await page.locator('#row5 [data-rx-codecopy-btn][data-rx-copied]').waitFor({ state: 'attached' });
    assert.equal(await readClip(), 'const answer = 42;');
    // Reading column width setting updates the column cleanly.
    const colSel = classic ? '[data-testid="primaryColumn"]' : 'main';
    assert.equal(await page.locator(colSel).evaluate(el => Math.round(el.getBoundingClientRect().width)), 640);
    await settings({ ...config, width: 'wide' });
    await page.waitForFunction(sel => Math.round(document.querySelector(sel)!.getBoundingClientRect().width) === 720, colSel);
    await settings({ ...config, width: 'narrow' });
    await page.waitForFunction(sel => Math.round(document.querySelector(sel)!.getBoundingClientRect().width) === 580, colSel);
    await settings(config);
    await page.waitForFunction(sel => Math.round(document.querySelector(sel)!.getBoundingClientRect().width) === 640, colSel);
    // Local keyword mute via ⌘K folds matching posts without affecting other rows.
    await paletteCmd('mute spoiler');
    await page.locator('#row5').waitFor({ state: 'hidden' });
    assert(await page.locator('#row1').isVisible());
    await paletteCmd('unmute spoiler');
    await page.locator('#row5').waitFor({ state: 'visible' });
    if (status) {
      // Thread focus hides non-author replies while preserving focal post and author's follow-up.
      await paletteCmd('focus author thread');
      await page.locator('#row3').waitFor({ state: 'hidden' });
      assert(await page.locator('#row1').isVisible());
      assert(await page.locator('#row2').isVisible());
      await paletteCmd('show all replies');
      await page.locator('#row3').waitFor({ state: 'visible' });
      // Clean link copy strips ?s=…&t=… tracking parameters.
      await paletteCmd('copy clean link');
      await page.waitForFunction(() => navigator.clipboard.readText().then(t => t === 'https://x.com/Author/status/1'));
      // Markdown copy includes author, clean link, and body text.
      await paletteCmd('copy post as markdown');
      await page.waitForFunction(() => navigator.clipboard.readText().then(t => t.includes('@Author') && t.includes('https://x.com/Author/status/1') && t.includes('Read about NASA and iOS.')));
      // Thread Markdown copy joins focal post and author's follow-up, omitting other users.
      await paletteCmd('copy thread as markdown');
      await page.waitForFunction(() => navigator.clipboard.readText().then(t => t.includes('Read about NASA and iOS.') && t.includes('---') && t.includes('HELLO WORLD 123!') && !t.includes('今天的 AI')));
    }
    const lines = await page.locator('#row1, #row2').evaluateAll(els => els.map(el => {
      const line = getComputedStyle(el, '::after');
      return { color: line.backgroundColor, height: line.height, events: line.pointerEvents };
    }));
    assert(lines.every(l => l.height === '1px' && l.events === 'none' && l.color !== 'rgba(0, 0, 0, 0)'));
    assert.equal(lines[0]!.color !== lines[1]!.color, status);
    if (status) {
      const color = await page.locator(classic ? 'article[data-rx-focal]' : '[data-rx-focal-row]').evaluate(el => getComputedStyle(el).backgroundColor);
      assert.notEqual(color, 'rgba(0, 0, 0, 0)');
      assert.notEqual(color, await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor));
    }
    await clickLink('#inline', source);
    if (classic) {
      await clickLink('#source', source);
      assert.match(await page.locator('#source').evaluate(el => getComputedStyle(el, '::after').content), /↗/);
      // Simulate X inserting the card late, then swapping in the player on click.
      await page.evaluate(video => {
        const player = document.querySelector('#player')!;
        const card = { url: 'https://t.co/Video' };
        const tweet = { card, entities: { urls: [{ url: 'https://t.co/Other', expanded_url: 'https://example.com/' }, { url: card.url, expanded_url: video }] } };
        const draw = (playing: boolean) => {
          player.innerHTML = `<div data-testid="card.wrapper">${playing
            ? '<div data-testid="card.layoutLarge.media" style="display:none!important"><iframe src="/i/cards-frame/1"></iframe></div>'
            : '<div data-testid="card.layoutSmall.media" style="display:none!important"><img></div><div><button role="button"><div data-testid="card.layoutSmall.detail"><div>youtube.com</div><div>Watch this</div></div></button></div>'}
            </div>${playing ? '<div><div><button role="button">来自 youtube.com</button></div></div>' : ''}`;
          Object.assign(player.firstElementChild!, { __reactFiberTest: { memoizedProps: { card }, return: { memoizedProps: { tweet } } } });
        };
        draw(false);
        player.querySelector('button')!.onclick = () => draw(true);
      }, video);
      await clickLink('#player a[data-rx-card-link]', video);
      assert(await page.locator('#player [data-rx-cardsrc]').isHidden());
      await page.locator('#player button').click();
      await page.waitForSelector('#player iframe', { state: 'attached' });
      await clickLink('#player a[data-rx-card-link]', video);
      assert(await page.locator('#player button').isHidden());
      await settings({ ...config, enabled: false });
      await page.locator('#player a[data-rx-card-link]').waitFor({ state: 'hidden' });
      await settings(config);
      await page.locator('#player a[data-rx-card-link]').waitFor({ state: 'visible' });
      // The same card element may be reused. Never retain a stale link or
      // turn non-web data into a navigable URL.
      await page.locator('#player [data-testid="card.wrapper"]').evaluate(el => {
        Object.assign(el, { __reactFiberTest: { memoizedProps: { card: { url: 'javascript:void(0)' } } } });
        el.replaceChildren('No web address');
      });
      await page.locator('#player a[data-rx-card-link]').waitFor({ state: 'detached' });
      assert(await page.locator('#player button').isVisible());
      await page.locator('#player [data-testid="card.wrapper"]').evaluate(el => el.remove());
    }
    await settings({ ...config, case: 'x' });
    await page.waitForFunction(() => document.querySelector<HTMLElement>('#caps')!.innerText === 'HELLO WORLD 123! @Ada');
    await settings(config);
    await page.waitForFunction(() => document.querySelector<HTMLElement>('#caps')!.innerText === 'hello world 123! @Ada');
    await page.locator('#caps span').evaluate(el => { el.firstChild!.nodeValue = 'NASA published today.'; });
    await page.waitForFunction(() => document.querySelector<HTMLElement>('#caps')!.innerText === 'NASA published today. @Ada');
    console.log(`${classic ? 'Classic' : 'Next'} ${status ? 'post' : 'feed'} (${config.ground}): passed`);
  }
} finally {
  await ctx.close();
}
