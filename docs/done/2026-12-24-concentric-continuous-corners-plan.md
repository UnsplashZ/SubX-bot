# 等距内缩与连续曲率圆角（Scheme 1 · Apple Continuous）统一规范方案

- Date: 2026-12-24
- Status: Approved (Scheme 1 `superellipse(1.6)` + unified token-driven architecture)
- Runtime verification: Production Docker Chrome 143 (`headless_shell`) and local Edge 159 both natively support CSS `corner-shape: superellipse(1.6)` and `corner-shape: squircle`.

## 1. Design Goal

1. **Continuous-Curvature Corners (`superellipse(1.6)`)** via native CSS Borders Level 4 `corner-shape` across all preview cards and utility cards (Help, Admin, Subscription List), with clean graceful fallback to standard rounded corners in unsupported browsers.
2. **Mathematically Concentric Nested Radii (`等距内缩`)** enforcing `R_outer = R_inner + inset` (or `R_inner = calc(R_outer - inset)`) across nested container pairs.
3. **DRY, Centralized Implementation**: define tokens, concentric derivations, global `corner-shape`, and circle/pill `round` exclusions **once** in `src/utils/designSystem.js` instead of scattering duplicate `corner-shape` or hardcoded pixel radii across individual renderers.

## 2. Architecture & Token System

### 2.1 Shared Design Tokens (`src/utils/designSystem.js`)
- Add `DESIGN_SYSTEM.cornerShape = 'superellipse(1.6)'`.
- Update `DESIGN_SYSTEM.radius` to a concentric token ladder:
  - `xs: '6px'` (tightly inset children inside `16px` containers at `10px` inset: `16 - 10 = 6px`)
  - `sm: '8px'` (compact inner elements / chips inside `16px` containers at `8px` inset: `16 - 8 = 8px`)
  - `md: '12px'` (nested media tiles, command rows, secondary inner blocks)
  - `lg: '16px'` (primary sub-cards, posters, media containers, platform groups, subscription cards)
  - `card: '24px'` (main glass card surface)
  - `container: '44px'` (`card 24px + container padding 20px = 44px`)
- Emit CSS variables in `generateUnifiedCSS`:
  ```css
  --corner-shape: ${DESIGN_SYSTEM.cornerShape};
  --radius-xs: ${DESIGN_SYSTEM.radius.xs};
  --radius-sm: ${DESIGN_SYSTEM.radius.sm};
  --radius-md: ${DESIGN_SYSTEM.radius.md};
  --radius-lg: ${DESIGN_SYSTEM.radius.lg};
  --radius-card: ${DESIGN_SYSTEM.radius.card};
  --radius-container: calc(var(--radius-card) + var(--spacing-container));
  ```

### 2.2 Single Global Continuous-Curvature Rule + Centralized Circle/Pill Reset (`src/utils/designSystem.js`)
- Avoid repeating `corner-shape` on dozens of selectors. Declare once in `generateUnifiedCSS`:
  ```css
  :where(*, *::before, *::after) {
      corner-shape: var(--corner-shape);
  }
  ```
- Audit every `border-radius: 50%` and `border-radius: 999px` selector across `designSystem.js`, `theme.js`, `helpCard.js`, and `subscriptionList.js`, and reset them in **one centralized `:where(...)` rule** to `corner-shape: round;` so circular avatars, status dots, verification badges, and stadium pills stay true circles/pills instead of turning into squircles.

### 2.3 Concentric Nesting Standardization
- **`.container` (`padding: var(--spacing-container)` = `20px`) → `.card`**:
  - `.container`, `.container.gradient-bg::before`, `.container.gradient-bg::after`: `border-radius: var(--radius-container)` (`44px`).
  - `.card`: `border-radius: var(--radius-card)` (`24px`, exact `44 - 20 = 24px`).
- **Utility cards (`helpCard.js`, `subscriptionList.js`)**:
  - Remove hardcoded `border-radius: 36px`, `20px`, `14px`, `10px`, `8px` overrides; consume `var(--radius-container)`, `var(--radius-card)`, `var(--radius-lg)`, `var(--radius-md)`, `var(--radius-sm)`, `var(--radius-xs)` directly from `designSystem.js`.
  - Concentric sub-pairs:
    - `helpCard.js`: `.platform-group` (`--radius-lg`, `padding: 10px`) → `.platform-item` (`border-radius: calc(var(--radius-lg) - 10px)` = `6px`, or `padding: 8px` → `8px`); `.cmd-item` (`--radius-md`) → `.cmd-code` (`--radius-xs`).
    - `subscriptionList.js`: `.user-card`, `.bangumi-card`, `.empty-tip` → `var(--radius-lg)`.
- **Preview card nested pairs (`theme.js`)**:
  - Primary sub-cards & media blocks (`orig-card`, `vote-card`, `embedded-resource-card`, `opus-link-card`, `user-stats`, `season-stats`, `season-poster-wrap`, `single-img`, `media-grid`, `note-thumb-item`, `article-cover-wrapper`, `live-cover-wrapper`) use `var(--radius-lg)` (`16px`).
  - Directly nested children derive from outer radius minus inset:
    - `.game-card` (`border-radius: var(--radius-lg); padding: 10px;`) → `.game-icon` (`border-radius: calc(var(--radius-lg) - 10px);`).
    - `.note-thumb-item` (`border-radius: var(--radius-lg);`) → `.note-more` (`right: 10px; bottom: 10px; border-radius: calc(var(--radius-lg) - 10px);`).
    - `.cover-meta-chip` / `.duration-badge`: `border-radius: var(--radius-sm)`.
  - Preserve existing explicit `border-radius: 12px;` assertions in `opus-link-card-style.test.js` and `embedded-resource-card-style.test.js` (which already match `--radius-md` and inherit `corner-shape` automatically).

### 2.4 Subpixel Overflow Tolerance Polish (`src/services/imageGenerator/generators/previewCard.js`)
- In `finalizePreviewLayout()`, use `element.scrollHeight > element.clientHeight + 2` (instead of `> element.clientHeight`) so 8-line `.xhs-desc` notes that fit completely do not falsely trigger the bottom fade mask from 1px subpixel rounding.

## 3. Target Files

- `src/utils/designSystem.js`
- `src/services/imageGenerator/core/theme.js`
- `src/services/imageGenerator/generators/helpCard.js`
- `src/services/imageGenerator/generators/subscriptionList.js`
- `src/services/imageGenerator/generators/previewCard.js`
- Unit tests: add/update tests verifying centralized `--corner-shape`, concentric `--radius-container` formula (`calc(var(--radius-card) + var(--spacing-container))`), circle/pill `corner-shape: round` preservation, and `helpCard`/`subscriptionList` token consumption.

## 4. Verification Plan

1. Run `npm test -- test/unit/rendering test/unit/preview-template test/unit/preview-layout test/unit/preview` and `git diff --check`.
2. Render live light & dark PNGs into `test/output/concentric-corners/` using Edge + Puppeteer for Bilibili dynamic, Douyin video, Xiaohongshu note, Help card, and Subscription List, and verify computed `borderRadius` & `cornerShape` in DOM (`getComputedStyle`) plus circular avatars stay `round`.

## Completion Record

- Completed: 2026-12-24
- Summary:
  - Centralized `cornerShape: 'superellipse(1.6)'` and concentric radius tokens (`xs: 6px`, `sm: 8px`, `md: 12px`, `lg: 16px`, `card: 24px`, `container: calc(var(--radius-card) + var(--spacing-container))` = `44px`) in `src/utils/designSystem.js`.
  - Added global continuous-curvature rules (`:where(*), :where(*)::before, :where(*)::after` with pseudo-elements outside `:where()` so gradient pseudo-elements render `superellipse(1.6)` in Chromium) paired with a centralized `corner-shape: round` reset for circular avatars, status dots, verification badges, and `999px` stadium pills.
  - Removed duplicated hardcoded radii in `helpCard.js`, `subscriptionList.js`, and `theme.js`, deriving nested children concentrically via `calc(var(--radius-lg) - <inset>)`.
  - Verified subpixel overflow tolerance (`scrollHeight > clientHeight + 2`) in `previewCard.js` so 8-line Xiaohongshu notes render without premature fade while 9+ lines fade cleanly.
- Verification:
  - `npm test -- test/unit/rendering test/unit/preview-template test/unit/preview-layout test/unit/preview test/unit/links test/unit/config/cacheManager-freshness.test.js` (65 unit test files passed) & `git diff --check` clean.
  - Real Chromium DOM `getComputedStyle` verified `44px`/`24px`/`16px`/`6px` `superellipse(1.6)` concentric radii and `round` circles/pills across 10 Light & Dark rendered screenshots (Bilibili dynamic, Douyin video, Xiaohongshu note, Help card, Subscription List).
