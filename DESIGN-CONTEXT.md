# PRISM design context

Read this before designing or restyling any part of PRISM. The source of truth for values is `views/style.py`. This file explains the intent behind them.

## What PRISM is
PRISM is a free set of tools that look through Indian mutual funds, indices and portfolios to show what really drives them. It also hosts two games and the author's Substack writing. Its audience is everyone, from first-time investors to professionals, so every result opens with a plain-English sentence before any numbers.

## Concept: the observatory
- **The left navigation is the night sky.** It is deep navy with a few fixed stars and a faint nebula (`views/sidebar.py`).
- **The home page is a small solar system** (`static/home-solar.html`). PRISM is the star, and each tool is a world in its own color. Writing is a comet.
- **Each tool page is the logbook an observer writes in.** Pages are light, quiet and precise.
- **Keep the space theme calm and astronomical, not sci-fi.** That means star charts, orbits and spectral lines. Avoid neon, glitch effects and "futuristic" fonts. Cinematic touches (lens flare, grain, camera flights) belong only on the home page.

## Spectral lines
Every tool owns one color (`LINES` in `views/style.py`). It marks the tool in the navigation, above its page title, on the left edge of its summary sentence, and on its world on the home page. Never reuse a tool's color for a different meaning.

| Tool | Color |
|---|---|
| Factor Analysis | `#5B93C7` |
| FBI Intelligence | `#35A3A8` |
| Drawdown Analysis | `#C9604F` |
| Efficient Frontier | `#6BAA6E` |
| Try to Time | `#D2A244` |
| Can You Handle It? | `#A274B5` |
| Writing | `#9FB2C6` |

## Color
- **Ink `#14212E`** is used for text and is also the action color for primary buttons and selected segments.
- **Muted `#525C68` and faint `#66707B`** are for secondary text. Both meet 4.5:1 contrast on white and on mist. Make faint text step back through size and weight, never by making it paler than `#66707B`.
- **Rust `#B54A3C`** is only for losses and warnings. **Brass `#B08A3E`** is the home accent and the tour pill.
- **Surfaces:** results sit on white, and control panels sit on mist `#F6F4EF` with a 1px `#E7E3DA` hairline.
- **Night (sidebar and home):** backgrounds run from `#0A1522` to `#05090F`, with text `#C9D4DF`, labels `#6C8299` (the darkest allowed for text) and gold `#D9B36A`.
- The site is light-only (`.streamlit/config.toml`), and charts are designed for white.

## Type
- **Inter** does the work: titles, controls, tables, every number and the summary sentence.
- **IBM Plex Mono** is for labels only, set small, uppercase and letter-spaced: the mark above a title, section marks, control labels and the navigation's index numbers.

## Shape and space
- Structure comes from space and hairlines, not shadows. Cards lift slightly on hover.
- Corners: 8px on controls, 12px on panels, 14px on cards.
- The content column is at most 1120px wide.

## Motion
- Motion is purposeful and slow: page transitions fly into and out of a tool's world.
- Under `prefers-reduced-motion`, stop all decorative motion: grain, twinkle, flights and card lifts.

## Accessibility baseline
- Meet WCAG 2.1 AA: 4.5:1 for text and 3:1 for icons and UI parts, on every surface.
- Make every interactive element reachable by keyboard, with a visible focus ring (gold on night surfaces, ink on paper).
- Home page labels must never sit on the sun's glow, on other labels, or under the bars. The label layout in `home-solar.html` enforces this, so keep it working when you add worlds.
