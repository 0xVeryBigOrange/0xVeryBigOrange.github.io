# 大橙子的项目 · Big Orange's Projects

Hub: https://0xverybigorange.github.io/

- `nav.js` — the shared cross-project navigation (🍊 项目 / Projects button + panel). **The project registry lives at the top of this file (`PROJECTS`).**
- `index.html` + `hub.js` + `hub.css` — the hub homepage, rendered from the same registry.
- `img/<id>.jpg` — card thumbnails (640×360). Missing image → emoji placeholder.

## Add a new project
1. Append one entry to `PROJECTS` in `nav.js` (`id`, `g` group, `icon`, `url`, `zh:[name,desc]`, `en:[name,desc]`, optional `slow:1` for Render free tier).
2. Optional: add `img/<id>.jpg`.
3. In the new site's HTML `<head>`/end of `<body>`: `<script src="https://0xverybigorange.github.io/nav.js" defer></script>`
   (on github.io sites `script-src 'self'` already allows it; on other hosts add `https://0xverybigorange.github.io` to the CSP `script-src`).
4. Push this repo. Every site picks up the change (GitHub Pages caches ~10 min).

Script-tag options: `data-pos="br|bl|tr|tl"`, `data-mpos` (phone corner), `data-mcompact="1"` (icon-only on phones), `data-x`/`data-y` (px), `data-mx`/`data-my` (phone offsets), `data-compact="1"` (icon only), `data-nobutton="1"` (call `OBONav.open()` yourself).
The nav hides itself inside iframes and on `?preview=1` / `?embed=1`.

## Per-site placement (phones avoid each site's bottom bars / game controls)
| site | attributes |
|---|---|
| gta6-web | `data-mpos="bl" data-mcompact="1" data-mx="14" data-my="240"` (above joystick) |
| crypto-temple `/temple/*` | `data-mpos="bl" data-mcompact="1" data-mx="12" data-my="180"` (above joystick, clear of the right action column) |
| btc-battle | `data-mpos="bl" data-mcompact="1"` |
| orange-daily | `data-mpos="tr" data-mcompact="1" data-mx="135" data-my="19"` (left of the 中文/EN toggle) |
| konglv | `data-mpos="tr" data-mcompact="1" data-mx="88" data-my="16"` (left of 进度) |
| OrangeOmens | `data-mcompact="1" data-my="76"` (above the tab bar) |
| others | default (bottom-right pill) |

Phone mode = width ≤ 640px, or touch landscape ≤ 500px tall: 44px tap targets, bottom-sheet panel, safe-area insets, button hides while scrolling down.
