// Checks on the built site, for what a look at the pages does not show. `npm run build` runs it
// after `astro build`; it lists every problem it finds and exits with 1 if there is any.
//
// * every link to the site lands: on a page that exists and, when it has an anchor, on its id;
// * an address that moved leads to where it moved to, with and without the slash at the end;
// * the two languages are the same page, and each one names itself and the other for the search
//   engines;
// * the share image is the hero of today;
// * nothing asks another host for a file, and nothing is hidden from who has no script or asks for
//   less motion.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import routing from '@vercel/routing-utils';
import { collectSources, manifestInputs } from './make-assets.mjs';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(site, 'dist');
const HOST = 'https://www.vibeflow.run';
const MOVED = ['/en/oracle-rules', '/pt-br/oracle-rules'];

const problems = [];
const check = (ok, problem) => { if (!ok) problems.push(problem); };
const read = (path) => readFileSync(join(site, path), 'utf8');
const all = (html, re) => [...html.matchAll(re)].map((m) => m[1]);

// The built pages by address ('/en/', '/en/commands/'), the root aside: it only sends to /en/.
const files = existsSync(dist) ? readdirSync(dist, { recursive: true }) : [];
const pages = new Map(files.filter((f) => /^(en|pt-br)\b.*index\.html$/.test(f))
  .map((f) => [`/${f.replace(/index\.html$/, '')}`, read(join('dist', f))]));
const english = [...pages.keys()].filter((page) => page.startsWith('/en/'));
check(english.length > 0, 'no page was built');

const idsOf = (html) => all(html, /\sid="([^"]+)"/g);
const linksOf = (html) => all(html, /<a\s[^>]*?href="([^"]+)"/g);
const { routes } = routing.getTransformedRoutes(JSON.parse(read('vercel.json')));

// What a link to the site leads to, or what is wrong with it.
function lands(href, from) {
  const url = new URL(href, HOST + from);
  if (url.origin !== HOST) return;
  const page = `${url.pathname.replace(/\/$/, '')}/`;
  if (!pages.has(page)) return check(false, `${from}: ${href} goes to a page that does not exist`);
  const id = decodeURIComponent(url.hash.slice(1));
  check(!id || idsOf(pages.get(page)).includes(id), `${from}: ${href} goes to an anchor that does not exist`);
}
for (const [page, html] of pages) for (const href of linksOf(html)) lands(href, page);

for (const address of MOVED.flatMap((moved) => [moved, `${moved}/`])) {
  const route = routes.find((r) => r.status >= 300 && r.status < 400 && new RegExp(r.src).test(address));
  if (route) lands(address.replace(new RegExp(route.src), route.headers.Location), address);
  else check(false, `${address}: the old address leads nowhere`);
}

const shape = (html) => JSON.stringify({
  ids: idsOf(html),
  links: linksOf(html).filter((href) => /^[/#]/.test(href)).map((href) => href.replace(/^\/(en|pt-br)\//, '/')),
  buttons: all(html, /<(button)\b/g).length,
});
for (const en of english) {
  const pt = en.replace('/en/', '/pt-br/');
  check(pages.has(pt), `${pt} does not exist`);
  if (!pages.has(pt)) continue;
  check(shape(pages.get(en)) === shape(pages.get(pt)), `${en} and ${pt} differ in ids, links or buttons`);
  for (const page of [en, pt]) {
    const html = pages.get(page);
    check(all(html, /<(h1)\b/g).length === 1, `${page}: not one h1`);
    const names = { canonical: page, 'hreflang="en"': en, 'hreflang="pt-BR"': pt, 'hreflang="x-default"': en };
    for (const [name, to] of Object.entries(names)) {
      const link = (html.match(/<link\b[^>]*>/g) ?? []).find((tag) => tag.includes(name)) ?? '';
      check(link.includes(`href="${HOST}${to}"`), `${page}: ${name} is not ${to}`);
    }
  }
}

const manifest = JSON.parse(read('scripts/assets/manifest.json'));
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
check(JSON.stringify(manifest.inputs) === JSON.stringify(manifestInputs(collectSources(site))), 'the share image is not the hero of today: run npm run assets');
for (const [file, hash] of Object.entries(manifest.outputs)) {
  check(sha256(readFileSync(join(site, 'public', file))) === hash, `public/${file} is not the one the generator made`);
}

// The rules of the style sheets, the ones in a media query too, without the steps of the animations.
const css = files.filter((f) => f.endsWith('.css')).map((f) => read(join('dist', f))).join('\n')
  .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
for (const [, selectors, body] of css.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
  if (!/(?:^|;)\s*(?:opacity:\s*0?(?:\.0+)?%?|visibility:\s*hidden)\s*(?:!important\s*)?(?:;|$)/.test(body)) continue;
  check(selectors.split(',').every((s) => s.trim().startsWith('html.motion-ok ')), `${selectors.trim()} is hidden where nothing will show it`);
}
const asked = [...all(css, /url\(["']?([^"')]+)/g), ...[...pages.values()].flatMap((html) => all(html, /<(?:script|link|img|source)\b[^>]*?\s(?:src|srcset|href)="([^"]+)"/g))];
for (const url of new Set(asked)) check(!/^(https?:)?\/\//.test(url) || url.startsWith(`${HOST}/`), `${url} is on another host`);

for (const problem of problems) console.error(`check-site: ${problem}`);
if (problems.length) process.exit(1);
console.log(`check-site: ok, ${pages.size} pages`);
