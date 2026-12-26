// Checks on the built home pages for the pipeline scene, the loop and the editions, the parts only
// the generated HTML can show. Run it after `npm run build`, from site/:
//   node scripts/check-pipeline.mjs
// It exits with 1 and lists every problem it finds.
//
// * the pipeline: the band is an image named by pipelineFlowLabel, with one window for each step, in
//   their order, and in each as many rows as the bands of the hero have; the waves have the canvas,
//   the audit a check on every row and, in the last one, the verdict, the only text of the band. The
//   four steps are in the document, lit and not hidden, each with its name and description and no
//   output line; the link to the commands page is there, and the old pipeline subtitle and extra
//   commands line are not. The life of a rule has its own title and subtitle, the bands named by
//   oracleHomeFlowLabel, four steps with what each one looks like in its file, the last one marked
//   as broken, and its link and note above the commands link;
// * the order of the sections: hero, pipeline, loop, editions, closing;
// * the loop: a dark stage, the thesis with its second line struck, every step of today, none of
//   the four operation lists (they live on the commands page), no link to them, and one link, to
//   the details;
// * the editions: six agents in today's order under the tagline, each copy button holding an exact
//   i18n command and the feedback of its language, the Claude Code tabs with both panels in the
//   document and the terminal one selected, and none of the agent descriptions, the three answers
//   or the three notes (they live on the commands page, which check-home.mjs reads).
// Every expected text is read from src/i18n.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const siteDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const outputs = [join(siteDir, 'dist'), join(siteDir, '.vercel', 'output', 'static')].filter((d) => existsSync(d));
const problems = [];
const fail = (msg) => problems.push(msg);

const unescape = (s) => s.replace(/\\(.)/g, '$1');
function i18nText(lang) {
  return readFileSync(join(siteDir, 'src', 'i18n', `${lang}.ts`), 'utf8');
}
// The value of a string key, single-quoted as the i18n files write them.
function i18nValue(lang, key) {
  const m = new RegExp(`\\n\\s*${key}:\\s*'((?:[^'\\\\]|\\\\.)*)'`).exec(i18nText(lang));
  return m ? unescape(m[1]) : undefined;
}
// The items of an array key of single-quoted strings.
function i18nArray(lang, key) {
  const m = new RegExp(`\\n\\s*${key}:\\s*\\[([\\s\\S]*?)\\n\\s*\\]`).exec(i18nText(lang));
  return m ? [...m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((x) => unescape(x[1])) : undefined;
}

const decode = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const plain = (html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
// Text compared with no whitespace and no backticks: inline code turns `x` into <code>x</code>.
const squash = (s) => s.replace(/`/g, '').replace(/<br\s*\/?>/g, '').replace(/\s+/g, '');
const attr = (tag, name) => {
  const v = new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
  return v === undefined ? undefined : decode(v);
};
const isHidden = (tag) => /\shidden(\s|=|>|\/)/.test(tag);

function section(html, id) {
  return new RegExp(`(<section\\b[^>]*\\sid="${id}"[^>]*>)([\\s\\S]*?)</section>`).exec(html);
}

// The windows of the band, one over each step, and the rows (what each [data-band] holds) of a
// piece of HTML. A window has no div inside, and a row no element of its own name.
const WINDOWS = ['waves', 'spec', 'code', 'audit'];
const bandRows = (html) =>
  [...html.matchAll(/<(span|li)\b[^>]*\sdata-band(?=[\s=>])[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2]);

function checkBand(html, body, verdict, where) {
  const heroRows = bandRows(/<div[^>]*\sclass="bands"[^>]*>([\s\S]*?)<\/ul>/.exec(html)?.[1] ?? '').length;
  if (!heroRows) fail(`${where}: no row in the bands of the hero`);
  const windows = [...body.matchAll(/(<div[^>]*\sdata-window="([^"]*)"[^>]*>)([\s\S]*?)<\/div>/g)];
  const names = windows.map((w) => w[2]);
  if (JSON.stringify(names) !== JSON.stringify(WINDOWS)) fail(`${where}: the band has the windows ${JSON.stringify(names)}`);
  for (const [, tag, name, inside] of windows) {
    const at = `${where}: the window of the ${name}`;
    const rows = bandRows(inside);
    if (attr(tag, 'aria-hidden') !== 'true') fail(`${at} is read by screen readers, which have the label of the band`);
    if (isHidden(tag) || /\shidden(\s|=|>)/.test(inside)) fail(`${at} hides something`);
    if (rows.length !== heroRows) fail(`${at} has ${rows.length} rows, and the hero ${heroRows}`);
    if (/<canvas\b/.test(inside) !== (name === 'waves')) fail(`${at}: the canvas goes in the waves, and only there`);
    const checks = rows.filter((row) => /\sclass="pipe-check"/.test(row)).length;
    if (checks !== (name === 'audit' ? rows.length : 0)) fail(`${at} has ${checks} checks`);
    const expected = rows.map((_, i) => (name === 'audit' && i === rows.length - 1 ? verdict : ''));
    if (JSON.stringify(rows.map(plain)) !== JSON.stringify(expected)) fail(`${at} reads ${JSON.stringify(rows.map(plain))}`);
  }
}

function checkPipeline(html, lang, where) {
  const key = (k) => i18nValue(lang, k) ?? `(missing ${k})`;
  const found = section(html, 'how');
  if (!found) return fail(`${where}: no #how section`);
  const body = found[2];
  const text = squash(plain(body));
  for (const k of ['pipelineLabel', 'howTitle', 'featSeeAll']) {
    if (!text.includes(squash(key(k)))) fail(`${where}: pipeline without ${k}`);
  }
  for (const k of ['howSubtitle', 'pipelineExtra', 'pipelineExtraList']) {
    if (text.includes(squash(key(k)))) fail(`${where}: pipeline still shows ${k}`);
  }
  const links = [...body.matchAll(/<a\b[^>]*\shref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)];
  const expectedLinks = [
    ['/' + lang + '/oracle-rules', key('oracleHomeLink')],
    ['/' + lang + '/commands', key('featSeeAll')],
  ];
  if (JSON.stringify(links.map(([, href, label]) => [href, plain(label)])) !== JSON.stringify(expectedLinks)) {
    fail(where + ': the pipeline must link to the oracle rules and commands pages, in that order');
  }
  const rules = /<article\b[^>]*\sid="oracle-rules"[^>]*>([\s\S]*?)<\/article>/.exec(body)?.[1] ?? '';
  const opening = /^\s*<h3\b[^>]*>([\s\S]*?)<\/h3>\s*<p\b[^>]*>([\s\S]*?)<\/p>\s*(<div\b[^>]*>)([\s\S]*?)<\/div>\s*<ol\b/.exec(rules.replace(/<!--[\s\S]*?-->/g, ''));
  if (!opening || plain(opening[1]) !== key('oracleHomeTitle') || plain(opening[2]) !== key('oracleHomeSubtitle')) {
    fail(where + ': the rules block must open with its title and subtitle, before the bands and the steps');
  }
  const ruleBands = [...(opening?.[4] ?? '').matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/g)].map((m) => plain(m[1]));
  const expectedBands = [key('oracleHomeSpecOne'), key('oracleHomeSpecTwo'), `${key('oracleHomeRuleId')} ${key('oracleHomeRule')}`];
  if (JSON.stringify(ruleBands) !== JSON.stringify(expectedBands)) fail(`${where}: the bands of the rule read ${JSON.stringify(ruleBands)}`);
  if (attr(opening?.[3] ?? '', 'role') !== 'img' || attr(opening?.[3] ?? '', 'aria-label') !== key('oracleHomeFlowLabel')) {
    fail(where + ': the bands of the rule are not an image named by oracleHomeFlowLabel');
  }
  const list = /<ol\b[^>]*>([\s\S]*?)<\/ol>\s*<p\b/.exec(rules)?.[1] ?? '';
  const ruleSteps = [...list.matchAll(/(<li\b[^>]*>)([\s\S]*?)<\/li>/g)];
  if (ruleSteps.length !== 4) fail(where + ': the rules block must have four steps followed by its link');
  ruleSteps.forEach(([, item, inside], i) => {
    const expected = ['Title', 'Desc', 'File', 'Proof'].map((part) => key(`oracleHomeStep${i + 1}${part}`)).join('');
    if (squash(plain(inside)) !== squash(expected)) fail(`${where}: step ${i + 1} of the rule reads "${plain(inside)}"`);
    const broken = (attr(item, 'class') ?? '').split(/\s+/).includes('rule-step--broken');
    if (broken !== (i === 3)) fail(`${where}: only the last step of the rule should be marked as broken`);
  });
  if (!squash(plain(rules)).endsWith(squash(key('oracleHomeLink') + key('oracleHomeNote')))) fail(where + ': the rules block must end with its link and its note');
  const band = /<div[^>]*class="[^"]*\bpipe-band\b[^"]*"[^>]*>/.exec(body)?.[0] ?? '';
  if (attr(band, 'role') !== 'img') fail(`${where}: the pipeline band is not role="img"`);
  if (attr(band, 'aria-label') !== key('pipelineFlowLabel')) fail(`${where}: the pipeline band is not named by pipelineFlowLabel`);

  checkBand(html, body, key('heroQuickStart4Desc').split('.')[0], where);

  const steps = [...body.matchAll(/(<li[^>]*\sdata-step\b[^>]*>)([\s\S]*?)<\/li>/g)];
  if (steps.length !== 4) fail(`${where}: ${steps.length} steps instead of 4`);
  steps.forEach((s, i) => {
    const n = i + 1;
    if (attr(s[1], 'data-active') !== 'true' || isHidden(s[1])) fail(`${where}: step ${n} is not lit at rest`);
    if (/\shidden(\s|=|>)/.test(s[2])) fail(`${where}: step ${n} hides something`);
    const stepText = squash(plain(s[2]));
    for (const k of [`step${n}Title`, `pipelineStep${n}Desc`]) {
      if (!stepText.includes(squash(key(k)))) fail(`${where}: step ${n} without ${k}`);
    }
    if (stepText !== squash(key(`step${n}Title`) + key(`pipelineStep${n}Desc`))) fail(`${where}: step ${n} shows more than its name and description`);
    if (/pipe-step__out/.test(s[2])) fail(`${where}: step ${n} still has an output line`);
  });
}

// The loop's four operation lists, by i18n prefix, and the id they live under on the commands page.
const LOOP_LISTS = ['loopOn', 'loopHosts', 'loopCompany', 'loopReq'];
const LOOP_SETUP_ID = 'loop-setup';

function checkLoop(html, lang, where) {
  const key = (k) => i18nValue(lang, k) ?? `(missing ${k})`;
  const found = section(html, 'loop');
  if (!found) return fail(`${where}: no #loop section`);
  if (!/\bgx-escuro\b/.test(attr(found[1], 'class') ?? '')) fail(`${where}: the loop is not on the dark stage`);
  const body = found[2];
  if (/\shidden(\s|=|>)/.test(body)) fail(`${where}: the loop hides something`);

  const [first, second] = key('loopTitle').split(/<br\s*\/?>/);
  const h2 = /<h2[^>]*>([\s\S]*?)<\/h2>/.exec(body)?.[1] ?? '';
  if (plain(h2) !== `${first} ${second}`.trim()) fail(`${where}: loop title reads "${plain(h2)}"`);
  const strike = /<span[^>]*class="[^"]*\bloop-strike\b[^"]*"[^>]*>([\s\S]*?)<\/span>/.exec(h2);
  if (!strike || plain(strike[1]) !== second) fail(`${where}: the strike is not on "${second}"`);

  const text = squash(plain(body));
  const strings = ['loopLabel', 'loopSubtitle', 'loopMore'];
  for (let n = 1; n <= 5; n++) strings.push(`loopStep${n}Title`, `loopStep${n}Desc`);
  for (const k of strings) if (!text.includes(squash(key(k)))) fail(`${where}: loop without ${k}`);
  // The four operation lists moved to the implement entry of the commands page (check-pages.mjs
  // finds them there, under #loop-setup): none of their items is left in the section, whose one
  // link, loopMore, goes to the README or the MANUAL.
  for (const b of LOOP_LISTS) {
    const items = i18nArray(lang, `${b}Items`);
    if (!items?.length) fail(`${where}: no ${b}Items in i18n`);
    for (const item of items ?? []) if (text.includes(squash(item))) fail(`${where}: loop still shows an item of ${b}Items`);
  }
  if (/<ul\b/.test(body)) fail(`${where}: loop still has a list besides its steps`);
  // One link, to the details: the link to the lists on the commands page left with loopSetupLink.
  const links = [...body.matchAll(/<a\b[^>]*\shref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)];
  if (links.some((m) => m[1].includes(`#${LOOP_SETUP_ID}`))) fail(`${where}: the loop still links to #${LOOP_SETUP_ID}`);
  if (text.includes(squash(key('loopSetupLink')))) fail(`${where}: the loop still shows loopSetupLink`);
  if (links.length !== 1) fail(`${where}: ${links.length} links in the loop instead of 1`);
  else if (plain(links[0][2]) !== key('loopMore')) fail(`${where}: the loop link reads "${plain(links[0][2])}"`);
  const steps = (/<ol\b[^>]*>([\s\S]*?)<\/ol>/.exec(body)?.[1].match(/<li\b/g) ?? []).length;
  if (steps !== 5) fail(`${where}: ${steps} loop steps in the ordered list instead of 5`);
  if (!body.includes(`href="${key('loopMoreHref')}"`)) fail(`${where}: loop without the loopMoreHref link`);
}

// The sections of the home page, in order: by id, and by class for the two that have none (the
// hero and the closing stage).
const HOME_ORDER = ['hero', 'how', 'loop', 'editions', 'cta'];
function checkOrder(html, where) {
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/.exec(html)?.[1] ?? '';
  const order = [...main.matchAll(/<section\b[^>]*>/g)].map((m) => {
    const classes = (attr(m[0], 'class') ?? '').split(/\s+/);
    return attr(m[0], 'id') ?? classes.find((c) => c === 'hero' || c === 'cta') ?? classes.join('.');
  });
  if (JSON.stringify(order) !== JSON.stringify(HOME_ORDER)) fail(`${where}: sections in the order ${JSON.stringify(order)}`);
}

const EDITIONS = ['codexTitle', 'hermesTitle', 'claudeTitle', 'cursorTitle', 'copilotTitle', 'opencodeTitle'];
const COMMANDS = ['codexInstall', 'codexInstall2', 'hermesInstall', 'hermesInstall2', 'claudeInstall', 'claudeInstall2', 'cursorInstall', 'copilotInstall', 'opencodeInstall'];

function checkEditions(html, lang, where) {
  const key = (k) => i18nValue(lang, k) ?? `(missing ${k})`;
  const found = section(html, 'editions');
  if (!found) return fail(`${where}: no #editions section`);
  const body = found[2];
  if (/\shidden(\s|=|>)/.test(body)) fail(`${where}: the editions hide something`);

  const names = [...body.matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map((m) => plain(m[1]));
  const expected = EDITIONS.map(key);
  if (JSON.stringify(names) !== JSON.stringify(expected)) fail(`${where}: editions ${JSON.stringify(names)} instead of ${JSON.stringify(expected)}`);

  const buttons = [...body.matchAll(/<button[^>]*\sdata-copy="[^"]*"[^>]*>([\s\S]*?)<\/button>/g)];
  const copies = buttons.map((b) => attr(b[0], 'data-copy')).sort();
  const commands = COMMANDS.map(key).sort();
  if (JSON.stringify(copies) !== JSON.stringify(commands)) fail(`${where}: copy buttons hold ${JSON.stringify(copies)}`);
  for (const b of buttons) {
    if (attr(b[0], 'data-copied') !== key('copied')) fail(`${where}: a copy button without the ${lang} feedback`);
    if (plain(b[1]) !== key('copyLabel')) fail(`${where}: a copy button reads "${plain(b[1])}"`);
  }

  const tabs = [...body.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map((m) => m[0]);
  if (tabs.length !== 2) fail(`${where}: ${tabs.length} Claude Code tabs instead of 2`);
  const selected = tabs.filter((tab) => attr(tab, 'aria-selected') === 'true').map((tab) => attr(tab, 'id'));
  if (JSON.stringify(selected) !== JSON.stringify(['ed-tab-cli'])) fail(`${where}: the selected Claude Code tab is ${JSON.stringify(selected)}, not ed-tab-cli`);
  for (const tab of tabs) {
    const id = attr(tab, 'aria-controls');
    const panel = new RegExp(`<div[^>]*\\sid="${id}"[^>]*>`).exec(body)?.[0];
    if (!panel || !/\sdata-gx-painel\b/.test(panel)) fail(`${where}: tab without its panel (${id})`);
    else if (isHidden(panel)) fail(`${where}: panel ${id} is hidden at rest`);
  }

  const text = squash(plain(body));
  const strings = ['editionsLabel', 'editionsTitle2', 'editionsTagline', 'claudeDesktopLabel', 'claudeCliLabel',
    'claudeStep1', 'claudeStep2', 'claudeStep4', 'claudeStep5', ...COMMANDS];
  for (const k of strings) if (!text.includes(squash(key(k)))) fail(`${where}: editions without ${k}`);
  const sub = /<p class="section-sub"[^>]*>([\s\S]*?)<\/p>/.exec(body)?.[1];
  if (sub === undefined || plain(sub) !== key('editionsTagline')) fail(`${where}: the editions subtitle is not editionsTagline`);
  // What left the section for the commands page, or left the site: none of it is here.
  const gone = ['editionsSubtitle2', 'editionsLoopKit', 'editionsHermesScan', 'editionsGitDisclaimer', 'editionsCostTitle',
    'editionsCostBody', 'editionsCodeTitle', 'editionsCodeBody', 'editionsFirstTitle', 'editionsFirstBody',
    ...EDITIONS.map((k) => k.replace('Title', 'Desc'))];
  for (const k of gone) if (text.includes(squash(key(k)))) fail(`${where}: editions still show ${k}`);
  if (/<dl\b/.test(body)) fail(`${where}: editions still have a definition list`);
}

if (!outputs.length) fail('no build output found (dist/ or .vercel/output/static/)');

for (const out of outputs) {
  for (const lang of ['en', 'pt-br']) {
    const file = join(out, lang, 'index.html');
    const where = relative(siteDir, file);
    if (!existsSync(file)) {
      fail(`${where} is missing`);
      continue;
    }
    const html = readFileSync(file, 'utf8');
    checkOrder(html, where);
    checkPipeline(html, lang, where);
    checkLoop(html, lang, where);
    checkEditions(html, lang, where);
  }
}

if (problems.length) {
  console.error(`check-pipeline: ${problems.length} problem(s)`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`check-pipeline: ok (${outputs.map((o) => relative(siteDir, o)).join(', ')})`);
