// Runs in the page's own world, before X's code. The stylesheet names X's
// test ids and roles by attributes of their own (data-rxt-*, data-rxr-*; see
// "Unique names" in x.content/index.ts). Those must be on an element by the
// time the browser first styles it. X builds a post and measures it in one
// go, before any observer can run, so a stamp added by the observer came one
// style pass late: every post was styled twice. Here the stamp is written in
// the same call that writes data-testid or role. Two on-demand lookups below
// also read X's post data for details missing from the rendered markup.
export default defineContentScript({
  matches: ['https://x.com/*', 'https://twitter.com/*', 'https://pro.x.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    type Pat = { name: string; op: string; v: string; attr: string };
    let exact: Record<string, string> | null = null;
    let pats: Pat[] = [];
    let seen = '';
    const load = () => {
      const raw = document.documentElement.getAttribute('data-rx-alias') ?? '';
      if (raw === seen) return;
      seen = raw;
      try {
        const j = JSON.parse(raw) as { exact: Record<string, string>; pats: Pat[] };
        exact = j.exact;
        pats = j.pats;
      } catch {
        exact = null;
        pats = [];
      }
    };
    const aliases = (name: string, val: string): string[] => {
      const out: string[] = [];
      const e = exact![`${name}=${val}`];
      if (e) out.push(e);
      for (const p of pats) if (p.name === name && (p.op === '^' ? val.startsWith(p.v) : p.op === '$' ? val.endsWith(p.v) : val.includes(p.v))) out.push(p.attr);
      return out;
    };
    const set = Element.prototype.setAttribute;
    type Card = { url?: string };
    type Tweet = {
      note_tweet?: { is_expandable?: boolean };
      entities?: { urls?: { url: string; expanded_url?: string }[] };
      card?: Card;
    };
    type Fiber = { return?: Fiber; memoizedProps?: { tweet?: Tweet; card?: Card } };
    function* postProps(el: Element) {
      const key = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
      let f = key ? (el as unknown as Record<string, Fiber>)[key] : undefined;
      for (let i = 0; i < 45 && f; i++, f = f.return) {
        if (f.memoizedProps) yield f.memoizedProps;
      }
    }
    // Is this quoted text a long post cut short?
    document.addEventListener(
      'rx:long',
      (e) => {
        try {
          const el = e.target as Element;
          for (const { tweet: t } of postProps(el)) {
            if (!t || typeof t !== 'object') continue;
            if (t.note_tweet?.is_expandable) set.call(el, 'data-rx-longq', '');
            break;
          }
        } catch {
          /* never in X's way */
        }
      },
      true,
    );
    // X renders a player as a button, then an iframe, with no outbound
    // anchor. Match the card's URL to its own post, even inside a quote.
    document.addEventListener(
      'rx:card-url',
      (e) => {
        const el = e.target;
        if (!(el instanceof Element) || !el.matches('[data-testid="card.wrapper"]')) return;
        el.removeAttribute('data-rx-card-url');
        try {
          let url: string | undefined;
          for (const { card, tweet } of postProps(el)) {
            url ??= card?.url;
            if (!tweet || typeof tweet !== 'object') continue;
            url ??= tweet.card?.url;
            const match = url && tweet.entities?.urls?.find((link) => link.url === url);
            if (match && match.expanded_url) url = match.expanded_url;
            break;
          }
          if (typeof url === 'string' && /^https?:\/\//i.test(url)) set.call(el, 'data-rx-card-url', url);
        } catch {
          /* Leave X's player alone if the card shape changes. */
        }
      },
      true,
    );
    const remove = Element.prototype.removeAttribute;
    const get = Element.prototype.getAttribute;
    Element.prototype.setAttribute = function (this: Element, name: string, value: string) {
      // Inline event handlers (setAttribute('oninput', …)): X's own framework
      // writes one on a spare element to test for event support, and x.com's
      // content security policy refuses it, as it would without this script.
      // But Chrome files that refusal under whichever extension has a frame
      // on the stack, and it turned up on this extension's Errors page. Such
      // a call is handed to the browser as a microtask instead, with no
      // script of ours on the stack. The handler never runs on x.com either
      // way; the attribute text lands a moment later rather than at once.
      if (typeof name === 'string' && name.length > 2 && (name.charCodeAt(0) | 32) === 111 && (name.charCodeAt(1) | 32) === 110) {
        queueMicrotask(set.bind(this, name, value));
        return;
      }
      if (name === 'data-testid' || name === 'role' || name === 'aria-label' || name === 'aria-modal') {
        load();
        if (exact) {
          try {
            const old = get.call(this, name);
            const next = String(value);
            if (old !== next) {
              if (old) for (const a of aliases(name, old)) remove.call(this, a);
              for (const a of aliases(name, next)) set.call(this, a, '');
            }
          } catch {
            /* never in X's way */
          }
        }
      }
      return set.call(this, name, value);
    };
  },
});
