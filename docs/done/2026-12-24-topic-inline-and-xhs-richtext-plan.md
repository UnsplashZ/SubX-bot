# 话题内联统一、小红书富文本清洗与缓存健壮性优化方案

- Date: 2026-12-24
- Status: Approved (Option A selected by user)
- Scope: Preview card topic typography, Xiaohongshu inline markup parsing, overflow fade mask, cacheManager path safety

## 1. Background & Findings

Live production renders and logs from `v3.35.3` revealed four issues:

1. **Topic tag styling (`.topic-tag`) looks loud and inconsistent with the redesigned neutral cards**:
   - Currently `.topic-tag` renders bright cyan capsule pills (`var(--color-secondary)` + `12%` translucent fill + `999px` pill radius + `padding: 3px 10px`).
   - Across Bilibili dynamics, Douyin video titles, and Xiaohongshu notes, clusters of cyan capsules visually overwhelm titles/body copy and clash with the restrained neutral top strip.
2. **Xiaohongshu structured inline markup (`#<label>[<marker>]#`) is broken**:
   - Real Xiaohongshu `desc` strings contain structured tokens such as `#图1[image_anchor]#是分布地图` and `#北京汤泉[话题]#`.
   - `matchTopicRun` stops at `[`, producing `#图1`, literal `[image_anchor]`, and a phantom topic `#是分布地图` from the closing `#`.
   - Common Xiaohongshu built-in emoji shortcodes such as `[笑哭R]` also render as raw bracket text.
3. **Aggressive overflow fade mask & short `.xhs-desc` cap**:
   - `.truncated` starts fading at `62%` (`linear-gradient(to bottom, #000 62%, transparent 100%)`), which dims almost the bottom 2 lines of a 5-line `.xhs-desc` block (and nearly 8 lines of a 20-line dynamic).
4. **Cache write `ENOENT` for keys containing `/` (production log bug)**:
   - `xhs_short` cache keys like `xhs_short_o/AKDqbzy6CKy` contain `/`; `cacheManager.js` joins `${key}.json` directly, failing with `ENOENT` on non-existent subdirectories.

## 2. Approved Design (Option A: Unified Native Inline Flow)

### 2.1 Unified Topic Typography (Bilibili + Douyin + Xiaohongshu)
- **Design tokens** (`src/utils/designSystem.js`):
  - Add semantic token `--color-topic`:
    - Light mode: `#3E5E7E` (calm, desaturated slate-blue ink)
    - Dark mode: `#91B2D4`
- **CSS rules** (`src/services/imageGenerator/core/theme.js`):
  - `.topic-tag, .topic-tag.rt-link-text`:
    - Pure inline text (`display: inline; background: none; border-radius: 0; padding: 0;`).
    - `margin: 0 3px 0 0; font-size: 1em; font-weight: 500; color: var(--color-topic);`
    - Remove capsule background, pill border-radius, and `display: inline-block` padding jitter.
  - `.title .topic-tag` (Douyin / Xiaohongshu titles with trailing hashtags):
    - `font-size: 0.76em; font-weight: 500; letter-spacing: 0;` so the bold headline remains visually dominant while trailing hashtags recede cleanly.
  - Bilibili official topic icon links (`.rt-link-inline` when wrapping `.topic-tag`, e.g., add `topic-link-inline` class in `renderIconLink` when `extraClassName === 'topic-tag'`):
    - `color: var(--color-topic); font-weight: 500;` so the `#` SVG icon and topic text share identical color and weight.
  - Preserve verbatim Bilibili `RICH_TEXT_NODE_TYPE_TOPIC` text (e.g., `#原神#`, `#鸣潮#`) and standard closed topics (`#旅行#`) to avoid mutating source semantics or breaking existing contracts.

### 2.2 Xiaohongshu Inline Entity Grammar & Emoji Shortcodes
- **Parser** (`src/services/imageGenerator/renderers/components/richtext.js`):
  - In `renderExternalRichText` / `renderPlainSpan`, parse Xiaohongshu structured inline entities **before** generic `#` topic scanning using the unified grammar `#([^#\n\[\]]+?)\[([^\s#\n\[\]]+)\]#`:
    - When marker (trimmed, lowercased) is `'话题'` or `'topic'`:
      render `<span class="topic-tag">#${renderTextWithEmojiFallback(label, emojiContext)}</span>`, consuming `[话题]#` completely.
    - When marker is any non-topic entity (`image_anchor`, `anchor`, `地点`, `poi`, `商品`, `good`, `店铺`, `shop`, `品牌`, `自定义`, etc.):
      render `<span class="inline-anchor">${renderTextWithEmojiFallback(label, emojiContext)}</span>`, stripping both `#` and `[<marker>]#` so `#图1[image_anchor]#是分布地图` renders cleanly as `<span class="inline-anchor">图1</span>是分布地图`.
  - Keep existing Douyin chained topics (`#抽象#搞笑`), spaced open topics (`#穿搭 #ootd`), and closed topics (`#旅行#`) intact.
  - Add a clean mapping helper for common Xiaohongshu built-in emoji shortcodes (e.g., `[笑哭R]`, `[微笑R]`, `[赞R]`, `[捂脸R]`, `[偷笑R]`, `[哭惹R]`, `[害羞R]`, `[派对R]`, `[哇R]`, `[暗中观察R]`, `[石化R]`, `[生气R]`, `[飞吻R]`, `[色色R]`, `[斜眼R]`, `[失望R]`, `[汗颜R]`, `[鼓掌R]`, `[大笑R]`, `[开心R]`, `[流泪R]`, `[爱心R]`, `[doge]`) applied only when `emojiContext` has no image icon for that token; leave unknown `[...]` intact.
  - Style `.inline-anchor` in `theme.js`: `font-weight: 600; color: var(--color-text); margin-right: 2px;`.
- **Blank-line normalization** (`src/services/imageGenerator/renderers/components/externalCard.js`):
  - Collapse whitespace-only lines (`/[ \t]+(?=\r?\n)/g` and `/(?:\r?\n[ \t]*){3,}/g` → `\n\n`) so lines containing stray tabs (`\n\t\n`) don't create excessive empty gaps.

### 2.3 Overflow Fade Band & `.xhs-desc` Max Height
- In `src/services/imageGenerator/core/theme.js`:
  - Update `.text-content.truncated, .orig-text.truncated, .article-excerpt.truncated, .article-body.truncated, .bangumi-desc.truncated`:
    - `-webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 1.6em), transparent 100%);`
    - `mask-image: linear-gradient(to bottom, #000 0%, #000 calc(100% - 1.6em), transparent 100%);`
  - Increase `.xhs-desc` `max-height` from `calc(22px * 1.68 * 5)` to `calc(22px * 1.68 * 8)`.

### 2.4 Cache Manager Path Safety (`src/utils/cacheManager.js`)
- Add `_resolveCacheFilePath(key)` in `src/utils/cacheManager.js`:
  - Keep safe existing keys (`user:123:test`, `video_BV1...`, `dynamic:123:456`, etc.) mapped identically to `${key}.json` for full backward compatibility.
  - Percent-encode path-unsafe characters (`/`, `\`, `?`, `*`, `"`, `<`, `>`, `|`, `\0`) and disallow `..` traversal so keys such as `xhs_short_o/AKDqbzy6CKy` or `xhs_short_a/abc?x=1` safely read/write a flat `.json` file inside `this.cacheDir` with zero `ENOENT`.

## 3. Target Files

- `src/utils/designSystem.js`
- `src/services/imageGenerator/core/theme.js`
- `src/services/imageGenerator/renderers/components/richtext.js`
- `src/services/imageGenerator/renderers/components/externalCard.js`
- `src/utils/cacheManager.js`
- `test/unit/rendering/external-richtext-rendering.test.js`
- `test/unit/rendering/richtext-node-rendering.test.js`
- `test/unit/rendering/external-card-rendering.test.js`
- `test/unit/config/cacheManager-freshness.test.js`

## 4. Verification Plan

1. Run unit tests:
   `npm test -- test/unit/rendering test/unit/config/cacheManager-freshness.test.js test/unit/links`
2. Run `git diff --check`.
3. Visually verify rendered PNGs (light & dark mode) on the 3 real live fixtures under `test/output/live-inspect/` (`bili-dynamic.json`, `douyin.json`, `xhs.json`) using Chromium/Puppeteer, confirming:
   - Zero cyan pill backgrounds on `.topic-tag` across all 3 platforms
   - `#图1[image_anchor]#是分布地图` renders cleanly as `图1 是分布地图`
   - `#北京汤泉[话题]#` renders cleanly as `#北京汤泉` without `[话题]#`
   - `[笑哭R]` renders as `😂`
   - Line 5 of the Xiaohongshu note is fully legible (no premature fade-out)
   - `cacheManager` writes/reads `xhs_short_o/AKDqbzy6CKy` cleanly without `ENOENT`.

## Completion Record

- Completed: 2026-12-24
- Summary:
  - Unified `.topic-tag` across Bilibili, Douyin, and Xiaohongshu as native inline slate-blue typography (`--color-topic`: `#3E5E7E` light / `#91B2D4` dark), removed cyan pill capsules, scaled title hashtags to `0.76em`, and synchronized Bilibili icon topic link color via `.rt-link-inline.topic-link-inline`.
  - Implemented Xiaohongshu `#<label>[<marker>]#` inline entity parsing in `richtext.js` (`[话题]`/`[topic]` -> `#label`, `[image_anchor]` and other non-topic markers -> `.inline-anchor` label), added 23 common Xiaohongshu built-in emoji shortcode fallbacks, and normalized whitespace-only blank lines in `externalCard.js`.
  - Tightened `.truncated` fade mask to `calc(100% - 1.6em)` and expanded `.xhs-desc` to 8 lines with 2px subpixel overflow tolerance in `previewCard.js`.
  - Added path-safe filename encoding (`_resolveCacheFilePath`) in `src/utils/cacheManager.js` (also escaping `%` and neutralizing `..`) to eliminate `ENOENT` on slash-containing cache keys like `xhs_short_o/...`.
- Verification:
  - `npm test -- test/unit/rendering test/unit/preview-template test/unit/preview-layout test/unit/preview test/unit/links test/unit/config/cacheManager-freshness.test.js` (65 unit test files passed) & `git diff --check` clean.
  - Visually verified Light & Dark Puppeteer renders on live Bilibili dynamic, Douyin video, and Xiaohongshu note fixtures.
