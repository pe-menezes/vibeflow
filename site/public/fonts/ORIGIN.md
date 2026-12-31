# Fonts: origin and license

The two families are under the SIL Open Font License 1.1. Each license sits next to the files, in `OFL-Geist.txt` and `OFL-JetBrainsMono.txt`, downloaded from `https://raw.githubusercontent.com/google/fonts/main/ofl/<family>/OFL.txt` (folders `geist` and `jetbrainsmono`).

The `woff2` files were downloaded on 2026-10-28 from Google Fonts, through the CSS at
`https://fonts.googleapis.com/css2?family=Geist:wght@300..700&family=JetBrains+Mono:wght@400..500&display=swap`
requested with the User-Agent of a current Chrome, which returns the variable versions. Only the `latin` and `latin-ext` subsets are kept, with the same `unicode-range` Google declares (copied into the `@font-face` rules of `site/src/styles/site.css`). The site serves these files itself and makes no request to Google.

Declared ranges: Geist, weights 300 to 700; JetBrains Mono, weights 400 and 500. Axes read from the `fvar` table of each file: Geist `wght 100..900`, JetBrains Mono `wght 400..800`.

| File | Family | Style | Weights | Subset | Bytes | sha256 | Source URL |
|---|---|---|---|---|---|---|---|
| `geist-latin-ext.woff2` | Geist | normal | 300 700 | latin-ext | 16540 | `58a6b173d5ca1dec92166ea3c6cb1a84a4144556d10928ac14e8e6b40e4787bd` | https://fonts.gstatic.com/s/geist/v5/gyByhwUxId8gMEwSGFWNOITddY4.woff2 |
| `geist-latin.woff2` | Geist | normal | 300 700 | latin | 29288 | `9b6f5ff45b278c744b5f379a2c4ecbaf858a842b8eaf82ac8d21b699ca16c608` | https://fonts.gstatic.com/s/geist/v5/gyByhwUxId8gMEwcGFWNOITd.woff2 |
| `jetbrains-mono-latin-ext.woff2` | JetBrains Mono | normal | 400 500 | latin-ext | 11596 | `9c38cb2d0d2d93c1ee6e21fa78db76f13ea7e15e15cc64214c7ca89b6aaa35c4` | https://fonts.gstatic.com/s/jetbrainsmono/v24/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPx7cwgknk-6nFg.woff2 |
| `jetbrains-mono-latin.woff2` | JetBrains Mono | normal | 400 500 | latin | 31340 | `2c32b9b3ee358c119e210f6f5195f9bd34894d78a785ff2e95d60e718e400af4` | https://fonts.gstatic.com/s/jetbrainsmono/v24/tDbv2o-flEEny0FZhsfKu5WU4zr3E_BX0PnT8RD8yKwBNntkaToggR7BYRbKPxDcwgknk-4.woff2 |
