# 预览卡片统一顶部极简眉条（方案 3 · 全中性灰图标+平台名）设计方案

## Context

在上一轮预览卡片重构（`docs/plans/2026-12-23-preview-card-ui-redesign-plan.md`）验收实图中，方案 A 的内置徽标在跨卡片并排查看时暴露出两个影响整体一致性的问题：

1. **位置分裂成 3 处**：有封面卡在封面左上角（视频/直播/番剧/外链视频），动态/专栏/图集在底栏右下角，用户主页在卡片右上角。
2. **配色分裂且局部浑浊**：封面角标为深黑磨砂，卡内标签为按内容色 `color-mix` 生成的多彩淡底胶囊（专栏偏土黄、用户偏暗豆沙红并与 `Lv6`/`大会员` 冲突、各平台色调不统一）。

经对比三套统一方案与三套平台标识样式，用户最终确定采用 **方案 3（所有卡片统一卡片内顶部极简眉条）+ 样式 2（右侧全中性灰「线性小图标 + 平台名」）**，并重点要求保证**图标与文字的垂直/水平对齐精度**。

## Problem

- 各类型卡片的徽标分别由 8+ 个渲染器各自硬编码插入不同容器（`.cover-container`、`.action-bar`、`.card-badge-bar`、`.profile-content`），既导致视觉位置不统一，也增加了维护复杂度。
- 抖音/小红书类型名带平台前缀（`抖音视频`、`小红书笔记`），在顶眉右侧加入平台标识后会造成语义重复。
- 顶部眉条左右两侧的 SVG 图标需要与中/英文字体在 `1000px` 画布下保持一致的视觉重心、字重和纵横对齐；同时必须继续兼容 `labelConfig` 群级显隐、充电专属 `⚡` 标记以及 `previewTemplate` v2 的 `data-layout-key="typeBadge"` 契约。

## Solution

### 1. 统一 DOM 结构与位置（100% 一致）

所有预览卡片（B 站视频/互动视频/动态/专栏/番剧/电影/纪录片/国创/电视剧/综艺/直播/用户/通用资源卡，以及抖音视频/图集/Live Photo、小红书视频/笔记）统一由 `previewCard.js` 在 `<div class="card">` 顶部作为首个子元素输出统一眉条：

```html
<div class="card card--bangumi" data-layout-key="card">
    <div class="type-badge card-top-strip" data-layout-key="typeBadge">
        <span class="type-badge-left">
            <span class="badge-icon">{typeIconSvg}</span>
            <span class="badge-label">{typeLabel}</span>
            <!-- 充电专属内容时显示 -->
            <span class="charging-mark" title="充电专属" aria-label="充电专属">{chargingSvg}<span>充电专属</span></span>
        </span>
        <span class="type-badge-platform">
            <span class="platform-icon">{platformIconSvg}</span>
            <span class="platform-label">{platformLabel}</span>
        </span>
    </div>
    {content}
</div>
```

- **开关兼容**：当 `labelConfig` 关闭当前类型标签时，`renderTypeBadge` 返回空字符串，卡片顶部无缝收起眉条，有封面的卡片自动全出血贴顶。
- **番剧/电影适配**：`bangumi.js` 用内部 `<div class="season-layout">` 承接原有全高左右分栏（左 360×480 海报 + 右等高信息栏，左右内边距统一为 `30px`），使顶部眉条可横贯整个 `.card` 顶部，且左侧海报不再被角标遮挡。
- **清理各渲染器冗余注入**：移除 `video.js`、`live.js`、`bangumi.js`、`dynamic.js`、`article.js`、`user.js`、`generic.js`、`douyin.js`、`xiaohongshu.js`、`externalCard.js` 中对 `typeBadgeHtml` 的重复透传与 `.card-badge-bar` 底部占位条。

### 2. 左右语义去重与中性配色规范

- **左（内容类型）**：移除外部平台重复前缀，保持纯粹内容类型：
  - B 站：`视频` / `互动视频` / `动态` / `专栏` / `番剧` / `电影` / `纪录片` / `国创` / `电视剧` / `综艺` / `直播` / `用户` / `收藏夹` / `音频` / `歌单` / `话题` / `合集` / `文集` / `笔记` / `课程`
  - 抖音：`视频`（`ICONS.video`） / `图集`（`ICONS.collection`） / `Live Photo`（`ICONS.livePhoto`）
  - 小红书：`视频`（`ICONS.video`） / `图文笔记`（`ICONS.note`）
- **右（来源平台）**：
  - `douyin_*` → `ICONS.douyin` + `抖音`
  - `xhs_*` → `ICONS.xiaohongshu` + `小红书`
  - 其他（B 站） → `ICONS.biliTv` + `哔哩哔哩`
- **全中性灰阶配色**：
  - 眉条底色与主卡一致（无厚重灰底块），底部以 `1px solid var(--color-border)` 细线分隔。
  - 左侧：图标 `var(--color-subtext)`，文字 `var(--color-text)`（`font-weight: 600`）。
  - 右侧：图标与平台名统一 `var(--color-subtext)`（略柔化至 `opacity: 0.85`，`font-weight: 500`）。
  - 唯一允许的彩色点缀：充电专属 `.charging-mark`（柔和暖琥珀微胶囊，浅色 `#B45309` / 深色 `#FBBF24`，底色 `rgba(245, 158, 11, 0.14)`）。

### 3. 图标与文字的严格光学与像素对齐规范

1. **统一画布水平基线**：`.card-top-strip` 使用 `padding: 15px 30px`，与 `.content`（`padding: 26px 30px 24px` / `28px 30px 24px`）和 `.season-layout`（`padding: 24px 30px 26px`）保持严格的 **`30px` 左右齐线**。
2. **固定方形图标盒**：
   - `.badge-icon`：`display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; flex: none;`
   - `.platform-icon`：`display: inline-flex; align-items: center; justify-content: center; width: 19px; height: 19px; flex: none;`
   - 内部 `<svg>` 统一 `display: block; width: 100%; height: 100%;`（杜绝 `inline` 基线下沉问题）。
3. **文本行盒对称居中**：
   - `.type-badge-left` 与 `.type-badge-platform` 均为 `display: inline-flex; align-items: center;`（左 `gap: 8px`，右 `gap: 7px`）。
   - `.badge-label`（`font-size: 19px; line-height: 1.25;`）与 `.platform-label`（`font-size: 17px; line-height: 1.25;`）确保文本盒与图标盒共享同一垂直中轴线（微调 CJK 光学基线偏差 ≤ 1px）。
4. **平台 SVG 视觉等重校准（`icons.js`）**：
   - `biliTv`、`douyin`、`xiaohongshu` 全部保持 `viewBox="0 0 24 24"`、`fill="none"`、`stroke="currentColor"`、`stroke-width="1.85"`，且图形边界均衡居中在 `(12, 12)` 附近，避免某一平台视觉偏大或偏重。

## Implementation Steps

1. **校准图标库与类型配置**
   - 检查并校准 `src/services/imageGenerator/renderers/icons.js` 中 `biliTv`、`douyin`、`xiaohongshu` 及全部类型图标的 `24×24` 居中包围盒与统一描边。
   - 更新 `src/services/imageGenerator/core/theme.js` 的 `getTypeConfig`：为每个类型配置纯粹 `label`、`icon` 与明确 `platform`（`bilibili` / `douyin` / `xiaohongshu`）。
2. **统一样式与眉条渲染入口**
   - 更新 `src/utils/designSystem.js`：将 `.type-badge` 样式重构为 `.type-badge.card-top-strip`（移除旧 `.type-badge--cover` / `.type-badge--inline` 彩色胶囊规则），落实严格的 `30px` 水平齐线、方形 flex 图标盒与中性灰阶配色。
   - 更新 `src/services/imageGenerator/core/theme.js`：移除 `.profile-content > :where(.type-badge--inline)`、`.card-badge-bar`，将 `.card--bangumi` 改为普通块容器并新增 `.season-layout`（`display: flex; align-items: stretch; padding: 24px 30px 26px; gap: 28px;`），同步调整 `:where(.cover-container) + .content` 间距。
   - 更新 `src/services/imageGenerator/generators/previewCard.js`：由 `renderTypeBadge` 生成统一的顶部眉条 HTML，并在 `renderLegacyPreviewBody` 中统一放置于 `.card` 首子节点。
3. **清理各内容渲染器**
   - 清理 `video.js`、`live.js`、`bangumi.js`（包裹 `.season-layout`）、`dynamic.js`、`article.js`、`user.js`、`generic.js`、`douyin.js`、`xiaohongshu.js`、`components/externalCard.js` 中的 `typeBadgeHtml` 传参和占位。
4. **同步单测与实图验收**
   - 更新 `test/unit/rendering/preview-card-content.test.js`、`test/unit/rendering/external-card-rendering.test.js`、`test/unit/rendering/preview-template-rendering.test.js`：验证全类型顶部眉条位置、左右平台与类型文案、充电标记、`labelConfig` 开关、以及 Puppeteer 实测下图标与文字的垂直居中对齐精度和左右边距齐线。
   - 运行全部渲染/模板/布局/链接/预览单测，并重跑 16 类卡片深浅色实图验收与顶眉细节放大检查。

## Risks and Mitigations

- **`previewTemplate` 自定义位移兼容**：`.type-badge.card-top-strip` 仍保留 `data-layout-key="typeBadge"`，模板 `transform` 与 `visible: false` 均可继续生效；当 `visible: false` 时眉条整体隐藏，不影响下方内容。
- **番剧 `data-layout-key` 结构变化**：`bangumi.js` 仅增加一层无 `data-layout-key` 的 `.season-layout` 布局容器，`card` / `typeBadge` / `cover` / `content` / `title` / `statusLine` / `stats` / `text` 所有角色键均完整保留。
- **CJK 字体垂直居中微差**：不同中文字体（macOS PingFang vs Linux Noto Sans CJK）下字面居中略有 0.5~1px 差异，通过 Puppeteer 实测图标与文本 `getBoundingClientRect()` 中心差值并放大目视检查来校准。

## Testing Strategy

1. `npm test -- test/unit/rendering test/unit/preview-template test/unit/preview-layout test/unit/links test/unit/preview`
2. 实渲全部 10 组真实 B 站链接 + 抖音/小红书多场景卡片的深浅色预览图，并专门裁剪放大顶部眉条核验图标与文字对齐精度。

## Completion Record

- **Completion date**: 2026-12-23
- **Delivered changes & final acceptance refinements**:
  - Unified top strip (`card-top-strip`) with neutral linear icons & platform labels across all card types (`0px` vertical icon-text center offset verified).
  - Removed redundant internal horizontal dividers inside card content areas; softened light-mode top-strip divider to `rgba(15, 23, 42, 0.045)`.
  - Added top-aligned crop (`object-position: top`) and subtle `1px solid var(--color-border)` frame for external platform note thumbnails.
  - Refreshed `docs/images/` and `README.md` preview showcase.
- **Verification**:
  - `npm test` passed across rendering, preview-template, preview-layout, links, preview, user-card emoji, and commands suites.
  - Live Bilibili, Douyin, and Xiaohongshu visual checks passed (light and dark modes).
