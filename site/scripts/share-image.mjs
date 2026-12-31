// Draws public/og-image.png, what shows when someone pastes the link: the name and the title of the
// home page, in English. Run `npm run share-image` when either changes. It needs Chrome.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import en from '../src/i18n/en.ts';

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const folder = mkdtempSync(join(tmpdir(), 'share-image-'));
const page = join(folder, 'page.html');
writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: Geist; font-weight: 300 700; src: url('file://${at('public/fonts/geist-latin.woff2')}'); }
  body { display: flex; flex-direction: column; justify-content: space-between; height: 900px; margin: 0; padding: 40px 100px 110px; box-sizing: border-box; overflow: hidden; background: #fff; color: #0d0d0d; font: 500 76px/1.08 Geist; letter-spacing: -0.045em; }
  img { display: block; width: 119.7%; margin: 0 0 0 -10.06%; }
  p { margin: 0; }
</style><img src="file://${at('../docs/assets/logo-light-still.svg')}"><p>${en.heroTitle.join('<br>')}</p>`);
execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', `--user-data-dir=${folder}/chrome`, '--window-size=1600,900', '--virtual-time-budget=2000', `--screenshot=${at('public/og-image.png')}`, page], { stdio: 'ignore' });
rmSync(folder, { recursive: true, force: true });
