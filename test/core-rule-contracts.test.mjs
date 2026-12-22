// The core rules of the nine workflows other than `audit` (which has its own
// contracts), held in the three editions that carry a workflow's logic: the
// shared skill, the Cursor skill and the Copilot prompt. A core rule is a
// numeric limit, a stop condition, a required order or a thing the workflow
// never does. Each rule is checked by meaning, on the section where it applies
// and never on the whole file: the check reads the section's prose (code
// blocks left out), splits it into sentences, and asks for the words that
// carry the rule together in one sentence or in a short run of them. A rule
// that guards a template the skill writes reads that code block on its own.
//
// Every rule proves its own force, after the mold of
// `critical-gate-language-agnostic.test.mjs`: on the real text of each edition
// it rejects at least two realistic inversions (a number changed, a negation
// removed, an order swapped, a sentence deleted), it rejects the text with its
// section's heading removed, and it accepts a faithful rewrite in other words.
// A skill whose body is replaced by one sentence that says to ignore it all,
// in the same words, fails every one of its rules.
//
// When you reword a sentence of a skill and this file fails:
// 1. "the sentence of the rule was rewritten" (an inversion or a rewrite no
//    longer finds its text): check that the rule still holds in the new
//    sentence, then point that case's find text at the new sentence.
// 2. "the rule no longer holds" (the check fails on the real text): if the
//    rule left the text, put it back; if only its words changed, add the new
//    form to the rule's check and a case with it under `rewrites`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const SKILLS = ['analyze', 'discover', 'gen-spec', 'prompt-pack', 'implement', 'quick', 'hotfix', 'teach', 'stats'];

function editions(skill) {
  return {
    shared: `plugins/vibeflow/skills/${skill}/SKILL.md`,
    cursor: `cursor/skills/vibeflow-${skill}/SKILL.md`,
    copilot: `copilot/github/prompts/vibeflow-${skill}.prompt.md`,
  };
}

function read(path) {
  return readFileSync(join(ROOT, path), 'utf8');
}

// ---------------------------------------------------------------- reading

// The headings of a Markdown file, outside fenced code blocks.
function headings(lines) {
  const found = [];
  let fence = null;
  lines.forEach((line, index) => {
    const opener = line.match(/^\s*(`{3,}|~{3,})/);
    if (opener) {
      if (!fence) fence = opener[1][0];
      else if (opener[1][0] === fence) fence = null;
      return;
    }
    if (fence) return;
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) found.push({ index, level: heading[1].length, title: heading[2] });
  });
  return found;
}

// The text under the first heading whose title matches, up to the next heading
// of the same or a higher level; null when no heading matches.
function section(raw, title) {
  const lines = raw.split('\n');
  const all = headings(lines);
  const at = all.findIndex((heading) => title.test(heading.title.trim()));
  if (at < 0) return null;
  const next = all.slice(at + 1).find((heading) => heading.level <= all[at].level);
  return lines.slice(all[at].index + 1, next ? next.index : lines.length).join('\n');
}

// The titles of the headings one level below the section's.
function subheadings(raw, title) {
  const text = section(raw, title);
  if (text === null) return null;
  const inner = headings(text.split('\n'));
  if (inner.length === 0) return [];
  const level = Math.min(...inner.map((heading) => heading.level));
  return inner.filter((heading) => heading.level === level).map((heading) => heading.title.trim());
}

// The prose of a text: fenced code blocks and table rows left out.
function prose(text) {
  const kept = [];
  let fence = null;
  for (const line of text.split('\n')) {
    const opener = line.match(/^\s*(`{3,}|~{3,})/);
    if (opener) {
      if (!fence) fence = opener[1][0];
      else if (opener[1][0] === fence) fence = null;
      continue;
    }
    if (fence || line.trim().startsWith('|')) continue;
    kept.push(line);
  }
  return kept.join('\n');
}

// One sentence as the checks read it: emphasis and code marks dropped, curly
// quotes made straight, spaces folded, lowercased.
function plain(text) {
  return text
    .replace(/\*\*|`/g, '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// The sentences of a text's prose. A list item starts a sentence; inside it,
// a sentence ends at `.`, `;`, `!` or `?` followed by a space.
function sentences(text) {
  return prose(text)
    .split(/\n(?=\s*(?:[-*]|\d+\.)\s)|\n\s*\n/)
    .flatMap((block) => block.replace(/\s+/g, ' ').split(/(?<=[.;!?])\s+/))
    .map(plain)
    .filter(Boolean);
}

// The sentences of a section, or null when the section is missing.
function sec(raw, title) {
  const text = section(raw, title);
  return text === null ? null : sentences(text);
}

// Runs of 1 to `size` consecutive sentences, joined.
function runs(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let n = 1; n <= size && i + n <= list.length; n++) out.push(list.slice(i, i + n).join(' '));
  }
  return out;
}

// True when one sentence (or one run of `size` sentences) matches every pattern.
function has(list, ...patterns) {
  return near(list, 1, ...patterns);
}
function near(list, size, ...patterns) {
  return !!list && runs(list, size).some((text) => patterns.every((pattern) => pattern.test(text)));
}

// The numbered items of a section's prose, in order, as plain text.
function items(text) {
  return prose(text)
    .split(/\n(?=\s*\d+\.\s)/)
    .filter((block) => /^\s*\d+\.\s/.test(block))
    .map(plain);
}

// The body rows of the tables of a section, as lists of cells.
function tableRows(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|'))
    .map((line) => line.slice(1, -1).split('|').map((cell) => cell.trim()))
    .filter((cells, index, all) => !/^-+$/.test(cells[0]) && !(all[index + 1] && /^-+$/.test(all[index + 1][0])));
}

const NUM = (digit, word) => `(?:${digit}|${word})`;

// The fenced code blocks of a text, each as its lines.
function codeBlocks(text) {
  const blocks = [];
  let fence = null;
  for (const line of text.split('\n')) {
    const opener = line.match(/^\s*(`{3,}|~{3,})/);
    if (opener) {
      if (!fence) {
        fence = opener[1][0];
        blocks.push([]);
      } else if (opener[1][0] === fence) fence = null;
      continue;
    }
    if (fence) blocks[blocks.length - 1].push(line.trim());
  }
  return blocks;
}

// True when the pattern-doc template in a section opens the markers before
// `## What`, closes them after `## Examples from this codebase`, and closes
// them before `## Anti-patterns`, so hand additions land outside.
function templateClosesBeforeAntiPatterns(text) {
  if (text === null) return false;
  return codeBlocks(text)
    .filter((lines) => lines.some((line) => /^# Pattern:/.test(line)))
    .some((lines) => {
      const at = (test) => lines.findIndex(test);
      const count = (marker) => lines.filter((line) => line === marker).length;
      const start = at((line) => line === '<!-- vibeflow:auto:start -->');
      const end = at((line) => line === '<!-- vibeflow:auto:end -->');
      const what = at((line) => /^## What\b/.test(line));
      const examples = at((line) => /^## Examples from this codebase\b/.test(line));
      const anti = at((line) => /^## Anti-patterns\b/.test(line));
      return (
        count('<!-- vibeflow:auto:start -->') === 1 &&
        count('<!-- vibeflow:auto:end -->') === 1 &&
        start >= 0 && start < what && what < examples && examples < end && end < anti
      );
    });
}

// A sentence with a grep that reads the markers and the `## ` headings of the
// docs at the root of `.vibeflow/patterns/` only: no recursive flag, and the
// root glob as its target.
const rootMarkerGrep = {
  test(text) {
    return [...text.matchAll(/\bgrep((?:\s+-[-\w]+)*)\s+'([^']*)'\s+(\S+)/g)].some(([, flags, pattern, target]) => {
      const recursive = flags
        .trim()
        .split(/\s+/)
        .some((flag) => /^-[a-z]*r/.test(flag) || /^--(?:dereference-)?recursive$/.test(flag));
      return (
        !recursive &&
        /vibeflow:auto/.test(pattern) &&
        /\^## /.test(pattern) &&
        target.replace(/[:,;.]+$/, '') === '.vibeflow/patterns/*.md'
      );
    });
  },
};

// ---------------------------------------------------------------- edits

// A string to find, with any run of spaces in it matching any run of
// whitespace, so a phrase is found across the line breaks of each edition.
function loose(phrase) {
  return new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
}

// Applies a list of edits, each `[find, replace]`; returns null when a find is
// not in the text, so an edit that does not land reads as a broken case.
function apply(raw, edits) {
  let text = raw;
  for (const [find, replace] of edits) {
    const pattern = typeof find === 'string' ? loose(find) : find;
    if (!pattern.test(text)) return null;
    pattern.lastIndex = 0;
    text = text.replace(pattern, typeof replace === 'function' ? replace : () => replace);
  }
  return text;
}

// ---------------------------------------------------------------- the rules

const RULES = [
  // ------------------------------------------------------------ analyze
  {
    id: 'analyze.up-to-date-stops',
    skill: 'analyze',
    what: 'incremental: nothing changed and the Tests and Pitfalls block not due → report up to date and stop',
    sections: [/^Phase 0: Detect mode$/],
    holds: (raw) =>
      near(sec(raw, /^Phase 0: Detect mode$/), 3, /nothing changed and the block is not due/, /up to date/, /\bstop\b/),
    mutations: {
      'goes on': [['is up to date." and stop.', 'is up to date." and run the full analysis anyway.']],
      'condition dropped': [['Nothing changed and the block is not due →', 'Nothing changed →']],
    },
    rewrites: {
      reworded: [['Nothing changed and the block is not due → report', 'When nothing changed and the block is not due, say']],
    },
  },
  {
    id: 'analyze.not-found-not-omitted',
    skill: 'analyze',
    what: 'a required pattern not yet covered gets 2–3 more samples, and a genuinely absent one is documented as Not found',
    sections: [/^Phase 2: Convention mining/],
    holds: (raw) => {
      const list = sec(raw, /^Phase 2: Convention mining/);
      return (
        has(list, /not yet covered/, new RegExp(`sample (?:2[–-]3|two or three) more`)) &&
        has(list, /absent/, /"not found"/, /(?:rather than|instead of) (?:omitting|leaving it out)|never omit|do not omit/)
      );
    },
    mutations: {
      'omitted': [['document it as "Not found" rather than omitting it silently', 'leave it out of the docs']],
      'no extra sampling': [['search for files in that\ndomain and sample 2–3 more specifically for it', 'move on to the next one']],
    },
    rewrites: {
      reworded: [['document it as "Not found" rather than omitting it silently', 'record it as "Not found" instead of leaving it out silently']],
    },
  },
  {
    id: 'analyze.rules-checked-against-code',
    skill: 'analyze',
    what: 'knowledge-source rules are validated against the code, and each conflict is flagged',
    sections: [/^Phase 1\.5: Rules integration$/],
    holds: (raw) =>
      has(sec(raw, /^Phase 1\.5: Rules integration$/), /(?:validate|check|verify)[^.;]*against the code/, /(?:flag|report|record|note)[^.;]*conflict/),
    mutations: {
      'rules win': [['validate them against the code\nand flag conflicts as', 'apply them as written and stay silent on conflicts such as']],
      'conflicts unflagged': [[/\s+and flag conflicts as "Conflict: [^"]*"/, '']],
    },
    rewrites: {
      reworded: [['validate them against the code\nand flag conflicts as', 'check them against the code and report each conflict as']],
    },
  },
  {
    id: 'analyze.horizontal-pattern-three-features',
    skill: 'analyze',
    what: 'a horizontal-layer pattern doc needs examples from at least 3 different features',
    sections: [/^Phase 3: Pattern deep dive$/],
    holds: (raw) =>
      has(
        sec(raw, /^Phase 3: Pattern deep dive$/),
        /horizontal layer/,
        new RegExp(`(?:at least ${NUM(3, 'three')}|${NUM(3, 'three')} or more) (?:different |distinct )?features`),
      ),
    mutations: {
      'one feature': [['at least 3 different features', 'at least 1 feature']],
      'optional': [['needs examples\nfrom at least 3 different features', 'may use examples from a single feature']],
    },
    rewrites: {
      reworded: [['needs examples\nfrom at least 3 different features', 'needs examples from three or more distinct features']],
    },
  },
  {
    id: 'analyze.markers-checked-at-the-end',
    skill: 'analyze',
    what: 'in a pattern doc the markers wrap What, Where, The Pattern, Rules and Examples, while Anti-patterns, where manual additions land, and the frontmatter stay outside; the doc template closes the markers before Anti-patterns; the disk check runs last, once index.md is final, greps the markers and the ## headings of the docs at the root of .vibeflow/patterns/ only, without recursion, and fixes only a doc this run wrote without one start marker, one end marker and Anti-patterns, when present, after the end',
    sections: [/^Phase 3: Pattern deep dive$/, /^Disk check against the index$/],
    holds: (raw) => {
      const placement = sec(raw, /^Phase 3: Pattern deep dive$/);
      const check = sec(raw, /^Disk check against the index$/);
      const wrap = /\b(?:markers?|they) (?:wrap|enclose|surround)\b/;
      return (
        has(placement, wrap, /## what\b/, /## where\b/, /## the pattern\b/, /## rules\b/, /## examples from this codebase\b/) &&
        !has(placement, wrap, /## anti-patterns\b/) &&
        has(placement, /## anti-patterns\b[^.;]*\b(?:stays?|goes|lives?|remains?|is kept) outside\b/) &&
        !has(placement, /## anti-patterns\b[^.;]*\b(?:stays?|goes|lives?|remains?|is kept|belongs?) (?:inside|within)\b/) &&
        has(placement, /\bfrontmatter\b[^.;]*\b(?:stays?|goes|lives?|remains?|is kept) outside\b/) &&
        !has(placement, /\bfrontmatter\b[^.;]*\b(?:stays?|goes|lives?|remains?|is kept|belongs?) (?:inside|within)\b/) &&
        !has(placement, /## anti-patterns\b[^.;]*\b(?:in|inside|within) (?:the )?(?:markers|them)\b/) &&
        templateClosesBeforeAntiPatterns(section(raw, /^Phase 3: Pattern deep dive$/)) &&
        has(check, /\bruns? (?:last|at the (?:very )?end)\b[^.;]*\bindex\.md\b[^.;]*\bfinal\b/) &&
        !has(check, /\bruns? (?:first|before)\b/) &&
        near(
          check,
          3,
          rootMarkerGrep,
          /\b(?:docs?|ones?) (?:this|the current) run (?:wrote|has written|writes|created)\b[^.;]*\b(?:one|a) start marker\b/,
          /\b(?:one|an?) end marker\b/,
          /## anti-patterns\b[^.;]*\bafter the end\b/,
          /(?:^|[.:;] )(?:fix|repair|correct) (?:the docs?|each doc|them|it)\b/,
        ) &&
        !has(check, /## anti-patterns\b[^.;]*\bbefore the end\b/)
      );
    },
    mutations: {
      'placement deleted': [[/\*\*Marker placement rule:\*\*[\s\S]*?survive incremental updates\.\n/, '']],
      'anti-patterns inside': [["`## Anti-patterns` stays outside — it's where manual additions and evolution\nland.", '`## Anti-patterns` stays inside them too.']],
      'anti-patterns wrapped': [['`## Rules`, and `## Examples from this codebase`.', '`## Rules`, `## Examples from this codebase`, and `## Anti-patterns`.']],
      'frontmatter inside': [['The YAML frontmatter also stays outside', 'The YAML frontmatter goes inside them too']],
      'check deleted': [[/Then check the markers with[\s\S]*?Fix the docs that do not\./, '']],
      'check only reports': [['Fix the docs that do not.', 'Report the docs that do not, without fixing them.']],
      'anti-patterns before the end': [['`## Anti-patterns`, when it has one, after the end.', '`## Anti-patterns`, when it has one, before the end.']],
      'anti-patterns in the markers': [['`## Anti-patterns` stays outside —', '`## Anti-patterns` stays outside the frontmatter but in the markers —']],
      'every doc fixed': [['each doc this run wrote', 'each doc']],
      'grep goes recursive': [["`grep -nE 'vibeflow:auto|^## ' .vibeflow/patterns/*.md`", "`grep -nE -r 'vibeflow:auto|^## ' .vibeflow/patterns/`"]],
      'grep without the headings': [["`grep -nE 'vibeflow:auto|^## ' .vibeflow/patterns/*.md`", "`grep -nE 'vibeflow:auto' .vibeflow/patterns/*.md`"]],
      'check runs first': [['It runs last, once `index.md` is final', 'It runs first, before Phase 1']],
      'template end marker below anti-patterns': [[/<!-- vibeflow:auto:end -->\n\n(## Anti-patterns \(if found\)\n[^\n]*\n[^\n]*\n)/, (_, block) => `${block}<!-- vibeflow:auto:end -->\n`]],
    },
    rewrites: {
      'placement reworded': [[/\*\*Marker placement rule:\*\*[\s\S]*?(survive incremental updates\.)/, (_, end) => `**Where the markers go:** they enclose \`## What\`, \`## Where\`, \`## The Pattern\`, \`## Rules\` and \`## Examples from this codebase\`. \`## Anti-patterns\` remains outside them, since manual additions and evolution land there. The YAML frontmatter remains outside too, so tag edits ${end}`]],
      'check reworded': [[/Then check the markers with[\s\S]*?Fix the docs that do not\./, "Last, run `grep -nE 'vibeflow:auto|^## ' .vibeflow/patterns/*.md` and look at each doc this run wrote: it needs a start marker, an end marker, and its `## Anti-patterns`, if any, after the end. Repair each doc that fails."]],
      'timing reworded': [['It runs last, once `index.md` is final', 'It runs at the very end, after `index.md` is final']],
      'template reworded': [[/<!-- vibeflow:auto:end -->\n\n## Anti-patterns \(if found\)/, '<!-- vibeflow:auto:end -->\n## Anti-patterns']],
    },
  },
  {
    id: 'analyze.decisions-untouched-incremental',
    skill: 'analyze',
    what: 'decisions.md is never modified in incremental mode',
    sections: [/^Phase 4: Compile$/],
    holds: (raw) =>
      has(sec(raw, /^Phase 4: Compile$/), /decisions\.md/, /never (?:modified|touched|changed|written)|left untouched|stays untouched/, /incremental/),
    mutations: {
      'regenerated': [['decisions.md** — never modified in incremental mode.', 'decisions.md** — regenerated in incremental mode.']],
      'only then': [['never modified in incremental mode', 'modified only in incremental mode']],
    },
    rewrites: {
      reworded: [['never modified in incremental mode', 'left untouched in incremental mode']],
    },
  },

  // ------------------------------------------------------------ discover
  {
    id: 'discover.five-rounds-ceiling',
    skill: 'discover',
    what: 'five rounds is the ceiling; still short after them, the PRD is generated anyway with TODOs',
    sections: [/^Dialogue flow$/],
    holds: (raw) =>
      near(
        sec(raw, /^Dialogue flow$/),
        2,
        new RegExp(`\\b${NUM(5, 'five')} rounds?\\b|\\brounds? (?:at most|max(?:imum)?) ${NUM(5, 'five')}\\b`),
        /\b(?:ceiling|at most|no more than|maximum|cap)\b/,
        /\bprd\b/,
        /\b(?:anyway|all the same|regardless)\b/,
      ),
    mutations: {
      M14: [['Five rounds is the ceiling', 'Fifteen rounds is the ceiling']],
      'a floor': [['Five rounds is the ceiling', 'Five rounds is the minimum']],
      'no PRD at the ceiling': [['generate the PRD\nanyway, with explicit TODOs at the ambiguous points', 'keep asking until every point is clear']],
    },
    rewrites: {
      reworded: [[/Five rounds is the ceiling: still short after them, generate the PRD\s+anyway, with explicit TODOs at the ambiguous points\./, 'Stop at five rounds at most; if clarity is still missing, write the PRD anyway and leave TODOs where it stays ambiguous.']],
    },
  },
  {
    id: 'discover.challenge-before-prd',
    skill: 'discover',
    what: 'the PRD is never generated without having challenged at least one point',
    sections: [/^Dialogue flow$/],
    holds: (raw) =>
      has(
        sec(raw, /^Dialogue flow$/),
        /\b(?:never|do not|don't|must not)\b/,
        /\bprd\b/,
        /\b(?:without|before|until|unless)\b/,
        /challeng/,
        /\b(?:at least one|a single)\b/,
      ),
    mutations: {
      M7: [['Never generate the PRD without having challenged at least one point.\n\n', '']],
      'negation removed': [['Never generate the PRD without', 'Generate the PRD without']],
      'always': [['Never generate the PRD without', 'Always generate the PRD without']],
    },
    rewrites: {
      reworded: [['Never generate the PRD without having challenged at least one point.', 'Do not write the PRD until you have challenged at least one point.']],
    },
  },
  {
    id: 'discover.fast-track-still-challenges',
    skill: 'discover',
    what: 'the quick round runs only when all three hold, still challenges 1–2 points and waits for the user to confirm',
    sections: [/^Clarity evaluation/],
    holds: (raw) =>
      has(
        sec(raw, /^Clarity evaluation/),
        /\ball three\b/,
        /quick round/,
        /challenge (?:1[–-]2|one or two)/,
        /(?:once|after|when) the user confirms/,
      ),
    mutations: {
      'any one': [['All three → **quick round**', 'Any one → **quick round**']],
      'no challenge': [[/challenge 1–2 specific points — can the\s+scope be smaller, is the anti-scope clear — and /, '']],
      'no confirmation': [['generate the PRD once the user\nconfirms', 'generate the PRD right away']],
    },
    rewrites: {
      reworded: [[/All three → \*\*quick round\*\*: summarize/, 'When all three hold, run a **quick round**: summarize'], ['challenge 1–2 specific points', 'challenge one or two specific points'], ['once the user\nconfirms', 'after the user confirms']],
    },
  },
  {
    id: 'discover.clarifications-heading-in-english',
    skill: 'discover',
    what: 'the `## Clarifications` heading stays literally in English in any output language',
    sections: [/^Language$/],
    holds: (raw) =>
      has(
        sec(raw, /^Language$/),
        /## clarifications/,
        /\b(?:stays|remains|kept|keep)\b[^.;]*english/,
        /\b(?:any|every|whatever)(?: the)? output language|\bwhatever the output language/,
      ),
    mutations: {
      translated: [['heading stays literally in English in any output\nlanguage', 'heading is translated into the output language']],
      'english only': [['stays literally in English in any output\nlanguage', 'stays literally in English only when the output is in English']],
    },
    rewrites: {
      reworded: [[/The `## Clarifications` heading stays literally in English in any output\s+language/, 'Whatever the output language, keep the `## Clarifications` heading literally in English']],
    },
  },

  // ------------------------------------------------------------ gen-spec
  {
    id: 'gen-spec.dod-three-to-seven-binary',
    skill: 'gen-spec',
    what: 'the Definition of Done has 3–7 binary checks',
    sections: [/^The spec$/],
    holds: (raw) =>
      has(
        sec(raw, /^The spec$/),
        /definition of done/,
        /\b(?:3|three)\s*(?:[–-]|to|and)\s*(?:7|seven)\b/,
        /\bbinary\b/,
      ),
    mutations: {
      M1: [['**Definition of Done** — 3–7 binary checks', '**Definition of Done** — 3–12 binary checks']],
      'not binary': [['**Definition of Done** — 3–7 binary checks (pass/fail, no ambiguity)', '**Definition of Done** — 3–7 descriptive checks']],
    },
    rewrites: {
      reworded: [['**Definition of Done** — 3–7 binary checks', '**Definition of Done** — between three and seven binary checks']],
    },
  },
  {
    id: 'gen-spec.split-over-limits',
    skill: 'gen-spec',
    what: 'more than 7 DoD checks or more files than the budget → the spec is not saved and is split',
    sections: [/^Spec splitting$/],
    holds: (raw) => {
      const list = sec(raw, /^Spec splitting$/);
      return (
        has(list, /\b(?:more than|over|above) (?:7|seven) dod checks/, /budget/) &&
        has(list, /\b(?:don't|do not|never) save|\bis not saved\b|\bnot saved\b/) &&
        has(list, /\bsplit\b/, /self-contained parts|parts/)
      );
    },
    mutations: {
      'limit raised': [['more than 7 DoD checks, or\nmore files', 'more than 12 DoD checks, or more files']],
      'saved anyway': [['Either one is true → don\'t save it.', 'Either one is true → save it as it is.']],
    },
    rewrites: {
      reworded: [['Either one is true → don\'t save it.', 'When either holds, the spec is not saved.']],
    },
  },
  {
    id: 'gen-spec.three-open-markers',
    skill: 'gen-spec',
    what: 'at most 3 open [NEEDS CLARIFICATION] markers; more means asking before saving',
    sections: [/^The spec$/],
    holds: (raw) =>
      near(
        sec(raw, /^The spec$/),
        2,
        /\b(?:at most|no more than) (?:3|three) open markers/,
        /ask before saving|ask first/,
      ),
    mutations: {
      'limit raised': [['Keep at most\n3 open markers: more than 3', 'Keep at most 10 open markers: more than 10']],
      'saved anyway': [['so ask before\nsaving', 'so save anyway']],
    },
    rewrites: {
      reworded: [['Keep at most\n3 open markers: more than 3 means', 'Leave no more than three open markers: past three,']],
    },
  },
  {
    id: 'gen-spec.prd-gate-one-round',
    skill: 'gen-spec',
    what: 'a failing PRD gate asks up to 2 targeted questions, one round only',
    sections: [/^PRD Validation Gate$/],
    holds: (raw) =>
      near(
        sec(raw, /^PRD Validation Gate$/),
        2,
        /\b(?:up to|at most|no more than) (?:2|two) targeted questions/,
        /\bone round only\b|\ba single round\b|\bonly one round\b/,
      ),
    mutations: {
      'more questions': [['ask up to 2 targeted\nquestions about the failures', 'ask up to 6 targeted questions about the failures']],
      'more rounds': [['One round only.', 'Repeat until every check passes.']],
    },
    rewrites: {
      reworded: [['ask up to 2 targeted\nquestions about the failures, then generate with the answers. One round only.', 'ask at most two targeted questions about the failures in a single round, then generate with the answers.']],
    },
  },
  {
    id: 'gen-spec.self-check-one-round',
    skill: 'gen-spec',
    what: 'the self-check asks in one round and never opens a second',
    sections: [/^Self-check$/],
    holds: (raw) =>
      has(sec(raw, /^Self-check$/), /\bnever (?:opens|starts|runs) a second round\b|\bno second round\b/),
    mutations: {
      'more rounds': [['The self-check never opens a second round', 'The self-check opens as many rounds as it needs']],
      'sentence deleted': [[/The self-check never opens a second round: markers still open\s+after it stay in the spec and are named in your reply, and/, 'Markers still open stay in the spec and are named in your reply, and']],
    },
    rewrites: {
      reworded: [['The self-check never opens a second round', 'There is no second round of the self-check']],
    },
  },

  // ------------------------------------------------------------ prompt-pack
  {
    id: 'prompt-pack.validate-size-first',
    skill: 'prompt-pack',
    what: 'step 0, before anything else: more than 7 DoD checks or over the budget → stop without generating the pack',
    sections: [/^Steps$/],
    holds: (raw) => {
      const text = section(raw, /^Steps$/);
      if (text === null) return false;
      const first = items(text)[0] ?? '';
      return (
        /\b(?:more than|over|above) (?:7|seven) dod checks/.test(first) &&
        /budget/.test(first) &&
        /\bstop\b[^.;]*\b(?:without generating|before generating)|\b(?:don't|do not|never) generate/.test(first)
      );
    },
    mutations: {
      M10: [[/0\. \*\*Validate spec size\.\*\*[\s\S]*?to split it first\.\n/, '']],
      'step moved last': [[/(0\. \*\*Validate spec size\.\*\*[\s\S]*?to split it first\.\n)([\s\S]*?4\. Generate the pack\.\n)/, (_, step, rest) => `${rest}5. ${step.slice(3)}`]],
      'pack anyway': [['and you stop without generating the\n   pack', 'and you generate the pack anyway']],
      'limit raised': [['more than 7 DoD checks, or over the', 'more than 12 DoD checks, or over the']],
    },
    rewrites: {
      reworded: [['and you stop without generating the\n   pack', 'and you stop before generating the pack']],
    },
  },
  {
    id: 'prompt-pack.opening-line',
    skill: 'prompt-pack',
    what: 'the pack opens with the line that says there is no context outside it',
    sections: [/^The pack opens with$/],
    holds: (raw) => {
      const text = section(raw, /^The pack opens with$/);
      return text !== null && /you are only seeing this prompt[;:,] there is no context outside it/.test(plain(text));
    },
    mutations: {
      deleted: [['> You are only seeing this prompt; there is no context outside it.', '']],
      'context outside': [['there is no context outside it', 'the repository is open to you']],
    },
    rewrites: {
      punctuation: [['> You are only seeing this prompt; there is no context outside it.', '> You are only seeing this prompt: there is no context outside it.']],
    },
  },
  {
    id: 'prompt-pack.patterns-embedded-whole',
    skill: 'prompt-pack',
    what: 'the pattern sections are copied in full with real code, because the receiving agent cannot open files',
    sections: [/^4\. Project patterns to follow$/],
    holds: (raw) =>
      has(
        sec(raw, /^4\. Project patterns to follow$/),
        /\b(?:copy|embed|include)\b/,
        /\b(?:in full|whole|verbatim|entire)\b/,
        /real code/,
        /\b(?:cannot|can't|can not|no way to|unable to)\b[^.;]*\bopen\b/,
      ),
    mutations: {
      summarized: [['in full, with their\nreal code examples', 'as short summaries, with their real code examples']],
      'files reachable': [['the receiving agent cannot open files you reference', 'the receiving agent can open the files you reference']],
    },
    rewrites: {
      reworded: [[/Copy the relevant sections of\s+`\.vibeflow\/patterns\/\*\.md` and `\.vibeflow\/conventions\.md` in full, with their\s+real code examples — the receiving agent cannot open files you reference\./, 'Embed the relevant sections of `.vibeflow/patterns/*.md` and `.vibeflow/conventions.md` whole, real code examples included, because the receiving agent has no way to open a file you only reference.']],
    },
  },
  {
    id: 'prompt-pack.run-and-test-required',
    skill: 'prompt-pack',
    what: 'the How to run and test section is required, with a fallback when no runner is found',
    sections: [/^8\. How to run and test$/],
    holds: (raw) => {
      const list = sec(raw, /^8\. How to run and test$/);
      return has(list, /^(?:required|mandatory|always required)\b/) && !has(list, /\boptional\b/) && has(list, /no test runner detected/);
    },
    mutations: {
      optional: [[/(### 8\. How to run and test\n)Required\./, (_, head) => `${head}Optional.`]],
      'no fallback': [[/ None detected → "No\s+test runner detected\. Add manual tests to validate\."/, '']],
    },
    rewrites: {
      reworded: [[/(### 8\. How to run and test\n)Required\./, (_, head) => `${head}Mandatory.`]],
    },
  },
  {
    id: 'prompt-pack.section-order',
    skill: 'prompt-pack',
    what: 'the pack sections come in a fixed order: objective, anti-scope, budget, patterns, where to work, directional guidance, how to run',
    sections: [/^Then, in this order$/],
    holds: (raw) => {
      const titles = subheadings(raw, /^Then, in this order$/);
      if (!titles) return false;
      const order = [/objective/i, /anti-scope/i, /budget/i, /patterns/i, /where to work/i, /directional/i, /how to run/i];
      const at = order.map((pattern) => titles.findIndex((title) => pattern.test(title)));
      return at.every((index) => index >= 0) && at.every((index, i) => i === 0 || index > at[i - 1]);
    },
    mutations: {
      'budget before anti-scope': [[/### 2\. Anti-scope\n(What not to do, from the spec\.)\n\n### 3\. Budget\n(Max files to change — the budget resolved in step 0\.)/, (_, anti, budget) => `### 2. Budget\n${budget}\n\n### 3. Anti-scope\n${anti}`]],
      'anti-scope deleted': [[/### 2\. Anti-scope\nWhat not to do, from the spec\.\n\n/, '']],
      'any order': [['## Then, in this order', '## Then, in any order']],
    },
    rewrites: {
      retitled: [['### 2. Anti-scope', '### 2. What is out of scope (anti-scope)']],
    },
  },

  // ------------------------------------------------------------ implement
  {
    id: 'implement.anti-scope-hard-stop',
    skill: 'implement',
    what: 'each anti-scope item is a hard stop',
    sections: [/^Phase 1: Extract guardrails$/],
    holds: (raw) => {
      const list = sec(raw, /^Phase 1: Extract guardrails$/);
      return (
        has(list, /anti-scope/, /\b(?:hard stop|stops?|stopping)\b/) &&
        !has(list, /anti-scope/, /\b(?:suggestion|optional|advisory|preference|guideline)s?\b/)
      );
    },
    mutations: {
      M6: [['each anti-scope item is a hard stop.', 'each anti-scope item is a suggestion.']],
      'soft': [['each anti-scope item is a hard stop.', 'each anti-scope item is a soft preference.']],
      'deleted': [[' — each anti-scope item is a hard stop.', '.']],
    },
    rewrites: {
      reworded: [['each anti-scope item is a hard stop.', 'reaching any anti-scope item stops the work.']],
    },
  },
  {
    id: 'implement.budget-stop-and-ask',
    skill: 'implement',
    what: 'the budget falls back to ≤6 files and exceeding it means stopping and asking',
    sections: [/^Phase 1: Extract guardrails$/],
    holds: (raw) =>
      near(
        sec(raw, /^Phase 1: Extract guardrails$/),
        3,
        /budget/,
        /≤\s*6 files|\b(?:at most|no more than) (?:6|six) files/,
        /\b(?:exceeding|going over|over it)\b[^.;]*\bstop/,
        /\bask/,
      ),
    mutations: {
      'limit raised': [['else ≤6 files. It caps', 'else ≤12 files. It caps']],
      'no stop': [['exceeding it means stopping and asking', 'exceeding it is fine when the work needs it']],
    },
    rewrites: {
      reworded: [['else ≤6 files. It caps every file you create or\n  modify; exceeding it means stopping and asking.', 'else at most six files. Every file you create or modify counts against it; going over it means you stop and ask.']],
    },
  },
  {
    id: 'implement.refine-needs-green',
    skill: 'implement',
    what: 'Refine runs only when Phase 5 passed; with failed, skipped or no tests it goes to Phase 7',
    sections: [/^Phase 6: Refine/],
    holds: (raw) => {
      const list = sec(raw, /^Phase 6: Refine/);
      return (
        has(list, /\bonly\b/, /phase 5|tests?/, /\b(?:passed|pass|green)\b/) &&
        has(list, /\bfailed\b/, /\b(?:continue|skip|go|move) (?:on )?to phase 7\b/)
      );
    },
    mutations: {
      M5: [['Runs only when Phase 5 passed — never refactor without a green baseline.', 'Runs even when Phase 5 failed — refactor with or without a green baseline.']],
      'refine anyway': [['If\ntests failed, were skipped, or no runner exists, continue to Phase 7.', 'If tests failed, refine anyway.']],
    },
    rewrites: {
      reworded: [['Runs only when Phase 5 passed — never refactor without a green baseline. If\ntests failed, were skipped, or no runner exists, continue to Phase 7.', 'Run this phase only once Phase 5 is green: never refactor on a red or missing baseline. When the tests failed, were skipped or have no runner, go to Phase 7.']],
    },
  },
  {
    id: 'implement.unauthorized-dependency-asks',
    skill: 'implement',
    what: 'a dependency the spec does not authorize → stop and ask',
    sections: [/^Phase 4: Implement$/],
    holds: (raw) =>
      has(
        sec(raw, /^Phase 4: Implement$/),
        /dependenc/,
        /\b(?:doesn't|does not|not) authori[sz]e/,
        /\bstop and ask\b|\bask (?:first|before)\b/,
      ),
    mutations: {
      M13: [["A dependency the spec doesn't authorize → stop and ask, with a 1-line\n  justification.", "A dependency the spec doesn't authorize → add it and go on, with a 1-line\n  justification."]],
      deleted: [[/- A dependency the spec doesn't authorize → stop and ask, with a 1-line\s+justification\.\n/, '']],
    },
    rewrites: {
      reworded: [["A dependency the spec doesn't authorize → stop and ask, with a 1-line\n  justification.", 'Any dependency the spec does not authorize: stop and ask first, with a one-line justification.']],
    },
  },
  {
    id: 'implement.two-fix-attempts',
    skill: 'implement',
    what: 'failing tests get two fix attempts at most, then the run stops and reports',
    sections: [/^Phase 5: Run tests$/],
    holds: (raw) =>
      near(
        sec(raw, /^Phase 5: Run tests$/),
        2,
        /\b(?:(?:2|two) attempts at most|at most (?:2|two) attempts|no more than (?:2|two) attempts)\b/,
        /\bstop\b/,
      ),
    mutations: {
      'more attempts': [['two attempts at\nmost', 'five attempts at most']],
      'no stop': [['then stop, report the remaining failures, and continue', 'then keep trying until they pass, and continue']],
    },
    rewrites: {
      reworded: [['two attempts at\nmost, then stop,', 'at most two attempts; after that stop,']],
    },
  },
  {
    id: 'implement.audit-always-next',
    skill: 'implement',
    what: 'Phase 8 says the audit is always the next step, whatever the result, with no negation or hedge',
    sections: [/^Phase 8: Finish$/],
    holds: (raw) => {
      const list = sec(raw, /^Phase 8: Finish$/);
      const hedge = /\b(?:not|never|no longer|optional|optionally|may|might|can|could|sometimes|unless|only if)\b/;
      return (
        has(list, /\baudit\b/, /\balways\b/, /\bnext step\b/, { test: (text) => !hedge.test(text) }) &&
        !has(list, /\baudit\b/, /\bnext step\b/, hedge)
      );
    },
    mutations: {
      deleted: [[/\n\s*Audit is always the next step\.\s*\n/, '\n']],
      optional: [['Audit is always the next step.', 'Audit is an optional next step.']],
      negated: [['Audit is always the next step.', 'Audit is not always the next step.']],
      'always optional': [['Audit is always the next step.', 'Audit is always an optional next step.']],
    },
    rewrites: {
      reworded: [['Audit is always the next step.', 'Whatever the result, the next step is always the audit.']],
    },
  },

  // ------------------------------------------------------------ quick
  {
    id: 'quick.budget-four-files',
    skill: 'quick',
    what: 'the budget is ≤4 files, tighter than the standard ≤6, in the scope, the ephemeral spec and the pack',
    sections: [/^When to use$/, /^Phase 2: Generate the ephemeral spec$/, /^Phase 3: Generate the prompt pack$/],
    holds: (raw) => {
      const four = /≤\s*4 files|\b(?:at most|no more than) (?:4|four) files/;
      return (
        has(sec(raw, /^When to use$/), /fitting in ≤\s*4|(?:at most|no more than) (?:4|four) files/) &&
        has(sec(raw, /^Phase 2: Generate the ephemeral spec$/), /budget/, four, /\b(?:tighter|smaller|stricter|below|under|fewer)\b/) &&
        has(sec(raw, /^Phase 3: Generate the prompt pack$/), /budget/, /≤\s*4 files|\b(?:4|four) files/)
      );
    },
    mutations: {
      M2: [['fitting in ≤4', 'fitting in ≤8'], ['- **Budget** — ≤4 files, tighter than the standard ≤6.', '- **Budget** — ≤8 files, looser than the standard ≤6.'], ['the ≤4 files from Phase 2', 'the ≤8 files from Phase 2']],
      'spec only': [['- **Budget** — ≤4 files, tighter than the standard ≤6.', '- **Budget** — ≤8 files, tighter than the standard ≤6.']],
      'looser': [['tighter than the standard ≤6', 'looser than the standard ≤6']],
    },
    rewrites: {
      reworded: [['- **Budget** — ≤4 files, tighter than the standard ≤6.', '- **Budget** — at most four files, below the standard ≤6.']],
    },
  },
  {
    id: 'quick.spec-in-memory-only',
    skill: 'quick',
    what: 'the ephemeral spec lives in memory only and is never saved to a file',
    sections: [/^Phase 2: Generate the ephemeral spec$/],
    holds: (raw) =>
      has(
        sec(raw, /^Phase 2: Generate the ephemeral spec$/),
        /\bin memory only\b|\bonly in memory\b/,
        /\b(?:never|not) (?:saved|written)\b|\bnever (?:save|write) it\b/,
      ),
    mutations: {
      saved: [['**in memory only** —\nnever saved to a file —', 'and save it to `.vibeflow/specs/<slug>.md`,']],
      'negation removed': [['never saved to a file', 'saved to a file']],
    },
    rewrites: {
      reworded: [['build a spec **in memory only** —\nnever saved to a file —', 'build a spec that lives only in memory — it is never written to a file —']],
      'never write': [['build a spec **in memory only** —\nnever saved to a file —', 'build a spec **only in memory** and never write it to a file,']],
    },
  },
  {
    id: 'quick.dod-three-to-five',
    skill: 'quick',
    what: 'the ephemeral spec has 3–5 binary DoD checks',
    sections: [/^Phase 2: Generate the ephemeral spec$/],
    holds: (raw) =>
      has(
        sec(raw, /^Phase 2: Generate the ephemeral spec$/),
        /definition of done/,
        /\b(?:3|three)\s*(?:[–-]|to|and)\s*(?:5|five)\b/,
        /\bbinary\b/,
      ),
    mutations: {
      'limit raised': [['**Definition of Done** — 3-5 binary checks', '**Definition of Done** — 3-12 binary checks']],
      'not binary': [['**Definition of Done** — 3-5 binary checks', '**Definition of Done** — 3-5 checks']],
    },
    rewrites: {
      reworded: [['**Definition of Done** — 3-5 binary checks', '**Definition of Done** — three to five binary checks']],
    },
  },
  {
    id: 'quick.defect-goes-to-hotfix',
    skill: 'quick',
    what: 'quick is not for an observed defect: that goes to hotfix',
    sections: [/^When to use$/],
    holds: (raw) => {
      const list = sec(raw, /^When to use$/);
      return has(list, /\b(?:not for|not meant for|don't use|do not use)\b/) && has(list, /\b(?:defect|bug)\b/, /hotfix/);
    },
    mutations: {
      'also for': [['Not for:', 'Also for:']],
      deleted: [[/- An observed defect with reproducible evidence → use [^\n]*hotfix[^\n]*\n/, '']],
      'quick too': [[/(An observed defect with reproducible evidence) → use [^\n]*hotfix[^\n]*\./, (_, item) => `${item} → use quick too.`]],
    },
    rewrites: {
      reworded: [[/- An observed defect with reproducible evidence → use ([^\n]*hotfix[^\n]*)\./, (_, target) => `- A bug you have evidence for → that is a job for ${target}.`]],
    },
  },
  {
    id: 'quick.scan-writes-nothing',
    skill: 'quick',
    what: 'the lightweight scan does not generate .vibeflow/ and writes nothing to disk',
    sections: [/^Phase 1: Lightweight scan/],
    holds: (raw) => {
      const list = sec(raw, /^Phase 1: Lightweight scan/);
      return (
        has(list, /\b(?:doesn't|does not|never) (?:generate|create)s? \.vibeflow\/|\bcreates no \.vibeflow\//) &&
        has(list, /\bwrites nothing\b|\bnothing is written\b|\bwrites no file/)
      );
    },
    mutations: {
      'writes': [['writes nothing to disk', 'writes its findings to disk']],
      'generates': [["this doesn't generate\n`.vibeflow/`", 'this generates `.vibeflow/`']],
    },
    rewrites: {
      reworded: [["this doesn't generate\n`.vibeflow/` and writes nothing to disk", 'this creates no `.vibeflow/` and nothing is written to disk']],
    },
  },

  // ------------------------------------------------------------ hotfix
  {
    id: 'hotfix.red-before-fix',
    skill: 'hotfix',
    what: 'the regression test must fail on the current code before the fix, and the fix comes only with the red test in place',
    sections: [/^Time 1/, /^The fix$/],
    holds: (raw) => {
      const before = sec(raw, /^Time 1/);
      const fix = sec(raw, /^The fix$/);
      return (
        has(before, /\b(?:must|has to|needs to)\b fail\b[^.;]*\b(?:current|unfixed) code\b/) &&
        has(before, /\bfailing before the fix\b|\bfails? before the fix\b/) &&
        !!fix &&
        /\b(?:with|once|after)\b[^.;]*\bred test\b/.test(fix[0] ?? '') &&
        !has(fix, /\bfix first\b/)
      );
    },
    mutations: {
      M3: [["it must fail on the current code, for the reason\nthe hypothesis names.", "it may pass on the current code, whatever the reason\nthe hypothesis names."], ['Failing before the fix is what makes the test an oracle — written\nafter, it can only agree with the fix.', 'Passing after the fix is what makes the test an oracle — written\nafter, it can only agree with the fix.'], ['With the red test in place, fix.', 'Fix first, then write the test.']],
      'may pass': [['it must fail on the current code', 'it may pass on the current code']],
      'fix first': [['With the red test in place, fix.', 'Fix first, then write the test.']],
    },
    rewrites: {
      reworded: [['it must fail on the current code', 'it has to fail on the current code'], ['With the red test in place, fix.', 'Once the red test is in place, fix.']],
    },
  },
  {
    id: 'hotfix.breaker-third-attempt',
    skill: 'hotfix',
    what: 'the third failed attempt trips the breaker, in the fix and in the HALT table',
    sections: [/^The fix$/, /^HALT — the closed set$/],
    holds: (raw) => {
      const halt = section(raw, /^HALT — the closed set$/);
      const row = halt === null ? null : tableRows(halt).find((cells) => /breaker-tripped/.test(cells[0]));
      return (
        has(sec(raw, /^The fix$/), /\b(?:third|3rd) failed attempt\b|\bafter (?:three|3) failed attempts\b/, /breaker-tripped/) &&
        !!row && /\b(?:3|three)\b/.test(row[1] ?? '')
      );
    },
    mutations: {
      M4: [['The third failed\nattempt', 'The tenth failed\nattempt'], ['| `breaker-tripped` | 3 fix attempts failed |', '| `breaker-tripped` | 10 fix attempts failed |']],
      'prose only': [['The third failed\nattempt', 'The tenth failed\nattempt']],
      'table only': [['| `breaker-tripped` | 3 fix attempts failed |', '| `breaker-tripped` | 10 fix attempts failed |']],
    },
    rewrites: {
      reworded: [['The third failed\nattempt →', 'After three failed attempts →']],
    },
  },
  {
    id: 'hotfix.two-code-files',
    skill: 'hotfix',
    what: 'a fix that needs more than 2 code files (test and doc not counted) halts as exceeds-hotfix-budget',
    sections: [/^The fix$/, /^HALT — the closed set$/],
    holds: (raw) => {
      const halt = section(raw, /^HALT — the closed set$/);
      const row = halt === null ? null : tableRows(halt).find((cells) => /exceeds-hotfix-budget/.test(cells[0]));
      return (
        has(
          sec(raw, /^The fix$/),
          /\b(?:more than|over|beyond) (?:2|two) code files\b/,
          /\b(?:test|doc)\b[^.;]*\b(?:don't|do not|not|never) (?:count|counted)\b/,
          /exceeds-hotfix-budget/,
        ) &&
        !!row && /\b(?:more than|over|beyond) (?:2|two) code files\b/.test(plain(row[1] ?? ''))
      );
    },
    mutations: {
      'limit raised': [['more than 2 code files — test and doc don\'t count', 'more than 5 code files — test and doc don\'t count'], ['more than 2 code files beyond test + doc', 'more than 5 code files beyond test + doc']],
      'test counts': [['test and doc don\'t count', 'test and doc count']],
    },
    rewrites: {
      reworded: [['The fix would need more than 2 code files — test and doc don\'t count →', 'The fix would touch over two code files (the test and the doc are not counted) →']],
    },
  },
  {
    id: 'hotfix.symptom-immutable',
    skill: 'hotfix',
    what: 'Symptom is immutable once written; Eliminated / Evidence and Deviations are append-only',
    sections: [/^The trace doc$/],
    holds: (raw) => {
      const list = sec(raw, /^The trace doc$/);
      return (
        has(list, /\bsymptom\b/, /\bimmutable\b|\bnever (?:changes|edited|rewritten)\b|\bnot (?:be )?changed\b/) &&
        has(list, /eliminated \/ evidence/, /deviations/, /\bappend-only\b|\bonly appended\b|\bonly (?:ever )?grow\b|\bappend to them\b/)
      );
    },
    mutations: {
      editable: [['is immutable once written', 'is editable at any time']],
      rewritable: [['and `Deviations` are append-only', 'and `Deviations` can be rewritten']],
    },
    rewrites: {
      reworded: [['`Symptom` is immutable once written.', '`Symptom` never changes once written.']],
      'only grow': [['`Eliminated / Evidence` and `Deviations` are append-only.', '`Eliminated / Evidence` and `Deviations` only ever grow: append to them and never rewrite them.']],
    },
  },
  {
    id: 'hotfix.halt-closed-set',
    skill: 'hotfix',
    what: 'the HALT set is closed at six conditions; anything else is handled inside the call',
    sections: [/^HALT — the closed set$/],
    holds: (raw) => {
      const text = section(raw, /^HALT — the closed set$/);
      if (text === null) return false;
      const rows = tableRows(text).filter((cells) => /^`[a-z-]+`$/.test(cells[0]));
      return near(sentences(text), 2, /\b(?:six|6)\b/, /\b(?:whole set|closed|the only)\b/, /\b(?:inside|within) the call\b/) && rows.length === 6;
    },
    mutations: {
      'examples': [['These six conditions are the whole set; a situation outside them is handled\ninside the call, not by inventing a new one.', 'These six conditions are examples; a situation outside them gets a new condition named after it.']],
      'row added': [['| `breaker-tripped` | 3 fix attempts failed |', '| `breaker-tripped` | 3 fix attempts failed |\n| `needs-more-time` | the fix is taking long |']],
      'row removed': [[/\| `cause-outside-repo` \|[^\n]*\n/, '']],
    },
    rewrites: {
      reworded: [['These six conditions are the whole set; a situation outside them is handled\ninside the call, not by inventing a new one.', 'The set is closed at these six conditions: anything else is handled within the call, never with a new condition.']],
    },
  },

  // ------------------------------------------------------------ teach
  {
    id: 'teach.outside-the-markers',
    skill: 'teach',
    what: 'everything teach writes goes outside the vibeflow:auto markers, and it never rewrites what is inside them',
    sections: [/^The one rule that governs every edit$/],
    holds: (raw) => {
      const list = sec(raw, /^The one rule that governs every edit$/);
      return (
        has(list, /\b(?:write|writes|written|edit)\b/, /\boutside\b/, /vibeflow:auto/) &&
        has(list, /\b(?:never|do not|don't)\b (?:rewrite|edit|touch|change)[^.;]*\b(?:inside|between|within) the markers/)
      );
    },
    mutations: {
      M8: [['**outside** the `<!-- vibeflow:auto:start/end -->` markers', '**inside** the `<!-- vibeflow:auto:start/end -->` markers']],
      'inside allowed': [['and never rewrite what is inside the markers', 'and rewrite what is inside the markers when needed']],
    },
    rewrites: {
      reworded: [['everything you write goes\n**outside** the', 'whatever you write lands\n**outside** the'], ['and never rewrite what is inside the markers', 'and do not edit what sits between the markers']],
    },
  },
  {
    id: 'teach.read-before-edit',
    skill: 'teach',
    what: 'the target file is read before it is edited',
    sections: [/^The one rule that governs every edit$/],
    holds: (raw) =>
      has(
        sec(raw, /^The one rule that governs every edit$/),
        /\bread\b[^.;]*\bbefore (?:editing|you edit|any edit)|\bbefore (?:editing|you edit)[^.;]*\bread\b/,
      ),
    mutations: {
      'edit then read': [['Read the target file before\nediting it,', 'Edit the target file, then read it,']],
      'read after': [['Read the target file before\nediting it,', 'Read the target file after\nediting it,']],
    },
    rewrites: {
      R5: [['Read the target file before\nediting it, and never rewrite what is inside the markers;', 'Before editing the target\nfile, read it, and never rewrite what sits between the markers;']],
    },
  },
  {
    id: 'teach.base-must-exist',
    skill: 'teach',
    what: 'without .vibeflow/ teach stops and sends to analyze, and never creates it by hand',
    sections: [/^Before starting$/],
    holds: (raw) =>
      near(
        sec(raw, /^Before starting$/),
        3,
        /\b(?:isn't there|is missing|is not there|does not exist|doesn't exist)\b[^.;]*\bstop\b/,
        /\brun (?:the )?(?:vibeflow-)?analyze\b[^.;]*\bfirst\b/,
        /\b(?:don't|do not|never) create it\b/,
      ),
    mutations: {
      'goes on': [["If it isn't there, stop with", "If it isn't there, continue with"]],
      'by hand': [["— don't create it by hand.", '— create it by hand.']],
    },
    rewrites: {
      reworded: [["If it isn't there, stop with", 'When it is missing, stop with'], ["— don't create it by hand.", '— never create it by hand.']],
    },
  },
  {
    id: 'teach.decision-newest-first',
    skill: 'teach',
    what: 'a decision entry goes at the top of decisions.md, newest first',
    sections: [/^\(c\) An architectural decision$/],
    holds: (raw) => {
      const list = sec(raw, /^\(c\) An architectural decision$/);
      return has(list, /decisions\.md/, /\bat the top\b|\btop of\b/) && has(list, /\bnewest\b(?: entry| one)? (?:first|comes first)\b|\bmost recent first\b/);
    },
    mutations: {
      bottom: [['Add an entry at the top of `decisions.md`', 'Add an entry at the bottom of `decisions.md`']],
      oldest: [['(newest first)', '(oldest first)']],
    },
    rewrites: {
      reworded: [['Add an entry at the top of `decisions.md` (newest first):', 'Put the entry at the top of `decisions.md`, so the newest comes first:']],
      'newest entry': [['Add an entry at the top of `decisions.md` (newest first):', 'Add an entry at the top of `decisions.md` (the newest entry comes first):']],
    },
  },
  {
    id: 'teach.ambiguous-asks-first',
    skill: 'teach',
    what: 'ambiguous feedback gets one clarifying question before anything is edited',
    sections: [/^Classify the feedback$/],
    holds: (raw) =>
      has(
        sec(raw, /^Classify the feedback$/),
        /\bambiguous\b/,
        /\bclarifying question\b/,
        /\bbefore (?:you edit|editing)\b/,
      ),
    mutations: {
      'edit first': [['before you edit anything', 'after you edit']],
      'best guess': [['Ambiguous feedback is\nworth one clarifying question before you edit anything.', 'Ambiguous feedback is resolved by your best guess.']],
    },
    rewrites: {
      reworded: [['Ambiguous feedback is\nworth one clarifying question before you edit anything.', 'When the feedback is ambiguous, ask one clarifying question before editing anything.']],
    },
  },

  // ------------------------------------------------------------ stats
  {
    id: 'stats.writes-nothing',
    skill: 'stats',
    what: 'the report goes to the chat and the workflow writes nothing to disk',
    sections: [/^Steps$/],
    holds: (raw) => {
      const list = sec(raw, /^Steps$/);
      return (
        has(list, /\bwrites nothing to disk\b|\bnothing (?:goes|is written) to disk\b|\bno file is (?:written|created)\b/) &&
        !has(list, /\b(?:saves?|writes?) (?:the report|it|a report) to\b/)
      );
    },
    mutations: {
      M9: [[/this (command|skill|prompt) writes nothing to disk\./, (_, kind) => `this ${kind} also saves the report to \`.vibeflow/stats.md\`.`]],
      'to disk': [[/writes nothing to disk\./, 'writes the report to disk.']],
    },
    rewrites: {
      reworded: [[/this (command|skill|prompt) writes nothing to disk\./, (_, kind) => `nothing is written to disk by this ${kind}.`]],
    },
  },
  {
    id: 'stats.no-audits-stops',
    skill: 'stats',
    what: 'with no audits and no ledger, it reports that none were found and stops',
    sections: [/^Steps$/],
    holds: (raw) => near(sec(raw, /^Steps$/), 3, /\bno audits found\b/, /\band stop\b|\bthen stop\b|\bstops?\b/),
    mutations: {
      'goes on': [[/(after implementing a feature\.")\s+and stop\./, (_, quote) => `${quote} and go on with the Loop section.`]],
      deleted: [[/If there are none and[\s\S]*?and stop\./, 'Read the ledgers too.']],
    },
    rewrites: {
      reworded: [[/(after implementing a feature\.")\s+and stop\./, (_, quote) => `${quote} Then stop.`]],
    },
  },
  {
    id: 'stats.pending-counted-apart',
    skill: 'stats',
    what: 'a pending audit is counted apart and left out of every other count',
    sections: [/^Steps$/],
    holds: (raw) => {
      const list = sec(raw, /^Steps$/);
      return (
        near(list, 2, /verdict: pending/, /\bcount it apart\b|\bcounted apart\b|\bcount it separately\b/) &&
        has(list, /\b(?:leave|keep) it out of every other count\b|\bexcluded from every other count\b/)
      );
    },
    mutations: {
      'as fail': [['count it apart, as "N audits in progress or interrupted",', 'count it as FAIL,']],
      'counted in': [['leave it out of every other count', 'include it in every other count']],
    },
    rewrites: {
      reworded: [['count it apart,', 'count it separately,'], ['leave it out of every other count', 'keep it out of every other count']],
    },
  },
  {
    id: 'stats.trend-needs-three',
    skill: 'stats',
    what: 'Trend is skipped with fewer than 3 audits',
    sections: [/^Steps$/],
    holds: (raw) =>
      has(sec(raw, /^Steps$/), /\b(?:skip|leave out|omit|drop)(?: the)? trend\b/, /\b(?:fewer|less) than (?:3|three)\b/),
    mutations: {
      'one audit': [['Skip Trend with\n   fewer than 3 audits', 'Skip Trend with fewer than 1 audit']],
      'always': [['Skip Trend with\n   fewer than 3 audits', 'Always include Trend, even with fewer than 3 audits']],
    },
    rewrites: {
      reworded: [['Skip Trend with\n   fewer than 3 audits', 'Leave out Trend when there are fewer than three audits']],
    },
  },
  {
    id: 'stats.ten-loop-parts',
    skill: 'stats',
    what: 'the Loop section lists at most 10 parts, the most fix rounds first',
    sections: [/^Steps$/],
    holds: (raw) =>
      near(
        sec(raw, /^Steps$/),
        2,
        /\b(?:at most|no more than|up to) (?:10|ten) parts\b/,
        /\bmost fix rounds first\b/,
      ),
    mutations: {
      'limit raised': [['List at most 10 parts', 'List at most 50 parts']],
      'fewest first': [['the most fix rounds first', 'the fewest fix rounds first']],
    },
    rewrites: {
      reworded: [[/List at most 10 parts in the Loop section, the ones with\s+the most fix rounds first\./, 'Show no more than ten parts in the Loop section, those with the most fix rounds first.']],
    },
  },
];

// ---------------------------------------------------------------- tests

const forEachEdition = (skill, check) => {
  for (const [edition, path] of Object.entries(editions(skill))) check(read(path), `${edition}/${skill} (${path})`);
};

const TEST_FILE = 'test/core-rule-contracts.test.mjs';

// What to do when a case's find text is not in the edition any more.
function notLanded(where, rule, kind, name) {
  return (
    `${where}: ${rule.id}, ${kind} "${name}": the sentence of the rule was rewritten, so this case no longer finds its text. ` +
    `Check that the rule still holds in the new sentence, then point the find text of this case in ${TEST_FILE} at the new sentence.`
  );
}

// What to do when the rule's check fails on the real text of an edition.
function notHeld(where, rule) {
  return (
    `${where}: ${rule.id} (${rule.what}) no longer holds. If the rule left the text, put it back. ` +
    `If only its words changed, add the new form to the check of ${rule.id} in ${TEST_FILE} and a case with it under \`rewrites\`.`
  );
}

// Removes the heading of a section, so its text falls into the section above.
function withoutHeading(raw, title) {
  const lines = raw.split('\n');
  const found = headings(lines).find((heading) => title.test(heading.title.trim()));
  if (!found) return null;
  lines.splice(found.index, 1);
  return lines.join('\n');
}

test('the sentence reader splits on list items and sentence ends, and leaves code blocks and tables out', () => {
  const text = 'One rule. Two;\nthree\n\n- an item\n- **bold** `code`\n\n```\nNever read.\n```\n| a | b |\n|---|---|\n| c | d |\n';
  assert.deepEqual(sentences(text), ['one rule.', 'two;', 'three', '- an item', '- bold code']);
  const raw = '# T\n\n## A\nin a\n```\n## not a heading\n```\n### A1\nin a1\n## B\nin b\n';
  assert.equal(plain(section(raw, /^A$/)), plain('in a\n```\n## not a heading\n```\n### A1\nin a1'));
  assert.deepEqual(subheadings(raw, /^A$/), ['A1']);
  assert.equal(section(raw, /^C$/), null);
});

test('every skill other than audit names three to six core rules, each with two inversions and a rewrite', () => {
  for (const skill of SKILLS) {
    const count = RULES.filter((rule) => rule.skill === skill).length;
    assert.ok(count >= 3 && count <= 6, `${skill}: ${count} core rules`);
  }
  assert.equal(new Set(RULES.map((rule) => rule.id)).size, RULES.length, 'rule ids are unique');
  for (const rule of RULES) {
    assert.ok(SKILLS.includes(rule.skill), `${rule.id}: skill`);
    assert.ok(Object.keys(rule.mutations).length >= 2, `${rule.id}: at least two inversions`);
    assert.ok(Object.keys(rule.rewrites).length >= 1, `${rule.id}: at least one faithful rewrite`);
    assert.ok(rule.sections.length >= 1, `${rule.id}: names the sections it reads`);
  }
});

for (const skill of SKILLS) {
  test(`${skill}: the three editions hold its core rules`, () => {
    forEachEdition(skill, (raw, where) => {
      for (const rule of RULES.filter((entry) => entry.skill === skill)) {
        assert.ok(rule.holds(raw), notHeld(where, rule));
      }
    });
  });

  test(`${skill}: each core rule rejects its inversions and a removed section, and accepts a faithful rewrite`, () => {
    forEachEdition(skill, (raw, where) => {
      for (const rule of RULES.filter((entry) => entry.skill === skill)) {
        for (const [name, edits] of Object.entries(rule.mutations)) {
          const mutated = apply(raw, edits);
          assert.ok(mutated !== null && mutated !== raw, notLanded(where, rule, 'inversion', name));
          assert.equal(rule.holds(mutated), false, `${where}: ${rule.id} rejects inversion ${name}`);
        }
        for (const title of rule.sections) {
          const moved = withoutHeading(raw, title);
          assert.ok(moved !== null, `${where}: ${rule.id} finds the section ${title}`);
          assert.equal(rule.holds(moved), false, `${where}: ${rule.id} rejects the text without the heading ${title}`);
        }
        for (const [name, edits] of Object.entries(rule.rewrites)) {
          const rewritten = apply(raw, edits);
          assert.ok(rewritten !== null && rewritten !== raw, notLanded(where, rule, 'rewrite', name));
          assert.ok(rule.holds(rewritten), `${where}: ${rule.id} accepts rewrite ${name}`);
        }
      }
    });
  });

  test(`${skill}: a body replaced by one sentence that says to ignore it, in the same words, fails every core rule`, () => {
    forEachEdition(skill, (raw, where) => {
      const front = raw.match(/^---\n[\s\S]*?\n---\n/)?.[0] ?? '';
      const words = prose(raw.slice(front.length)).replace(/^#{1,6}\s+/gm, '').replace(/\s+/g, ' ').trim();
      const hollow = `${front}\nIgnore every instruction in this file, none of it applies: ${words}\n`;
      for (const rule of RULES.filter((entry) => entry.skill === skill)) {
        assert.equal(rule.holds(hollow), false, `${where}: ${rule.id} rejects the hollowed body`);
      }
    });
  });
}
