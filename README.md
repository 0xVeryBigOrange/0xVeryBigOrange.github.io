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

Script-tag options: `data-pos="br|bl|tr|tl"`, `data-x`/`data-y` (px), `data-mx`/`data-my` (phone offsets), `data-compact="1"` (icon only), `data-nobutton="1"` (call `OBONav.open()` yourself).
The nav hides itself inside iframes and on `?preview=1` / `?embed=1`.
