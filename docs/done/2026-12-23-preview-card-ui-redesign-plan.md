# 预览卡片与工具卡片 UI 系统性重构方案

## Context

当前 SubX Bot 已具备较为完整的多端内容解析与图片卡片渲染体系（涵盖 B 站视频/动态/转发/专栏/番剧电影/直播/用户主页、抖音视频/图集/Live Photo、小红书视频/笔记，以及帮助菜单、管理面板与订阅列表），并已引入分层氛围渐变背景（`previewGradientModel.cjs`）和深浅色主题切换。

通过将最新代码（`v3.32.9`）对 10 组真实 B 站链接进行浅色/深色实测渲染（输出位于 `test/output/`），并对照外部平台与工具类卡片源码、以及市面上同类解析产品（`nonebot-plugin-parser`、`bilichat`、`dynrender_skia`、豆瓣/即刻/少数派分享卡）的视觉规范，梳理出多项影响 QQ 群聊缩略图扫读体验与整体精致度的共性及专项问题。本方案旨在完成一次系统性的 UI 与排版升级，同时保持与 `previewTemplate`、`labelConfig` 及现有单测体系的兼容。

## Problem

### 1. 跨卡片系统级问题
1. **外置 Type Badge 突兀且浪费空间**：`.type-badge` 孤悬于 `.card` 上方，独占约 80px 顶部空间（右侧 80% 留空且向左偏移 6px 未对齐），使用高饱和渐变底、彩色外发光阴影及彩色 Emoji（粉底蓝图标、蓝底黑手机等），抢夺内容焦点；且与抖音/小红书封面的 `.cover-badge` 重复。
2. **多层嵌套内边距导致左对齐基线断裂**：`.container (24px)` → `.card (28px)` → `.content (24px)` 叠加，再叠加无挂件 `.avatar-wrapper` 固定 `128px`（头像本体 `96px` 产生 `16px` 透明死边），导致视频/直播/专栏卡片出现封面、头像、标题三根错位的左对齐线；内外圆角（`20px` / `18px`）亦不符合同心圆角关系。
3. **三套图标体系混用**：顶部徽标与帮助卡使用彩色 Emoji，数据栏使用厚重的实心 Material 图标（`30~32px`），认证标为扁平 SVG；且跨卡片互动栏顺序不一致（专栏为 `分享/点赞/评论`、`gap: 24px`，动态为 `分享/评论/点赞`、`gap: 48px`）。
4. **半透明截断遮罩缺陷与专栏双重截断**：`.truncated::after` 使用半透明 `--color-card-bg`（`0.75` 不透明度），在视频底部形成生硬的浅色矩形色块；专栏 `.article-excerpt` 同时叠加 `-webkit-line-clamp: 3` 和 `72px` 高渐变遮罩，直接把第 3 行糊灰。
5. **深色模式子卡明度反转塌陷**：深色模式下 `--color-soft-bg: #12161B` 比主卡更黑，导致用户数据块、相关游戏紧凑卡、内嵌视频底栏、转发顶栏、直播 `OFFLINE` 标签均呈“凹陷黑洞”观感；浅色 `0.75` 半透明卡片易被偏色封面染灰。
6. **画布宽度随用户名动态膨胀**：长用户名拉宽视口导致同群卡片字号在 QQ 缩放后忽大忽小。
7. **图片加载失败缺兜底**：实测动态中 `.avatar-frame`（以及 `.decoration-card`）缺少 `onerror="this.style.display='none'"`，挂件图抖动失败时会在头像上覆盖 `160×160` 裂图方框。

### 2. 各类型卡片专项痛点
- **视频卡**：时长埋在发布时间文本中（未放封面右下角），未展示后端已返回的 `danmaku / coin / favorite` 及分 P 数 `videos`，简介上限过松（`800px`）导致长 CV 表将视频卡拉成 `1:1.72` 超长图。
- **番剧 / 电影 / 纪录片卡**：全宽 `3:4` 海报拉高至 `1:2.03 ~ 1:2.26`（高度近 `3000px`），在 QQ 聊天窗被压成细长条；`status-line` 空格拼接难扫读；核心评分埋在统计末尾无突出。
- **直播卡**：全大写英文 `LIVE / OFFLINE` 与中文界面割裂；未开播仍显示 `0人气 / xxx人看过`；分区前使用 `★` 语义不符。
- **动态 / 转发 / 专栏卡**：转发原动态正文字号跌至 `20px` 浅灰，且外框 `2px` + 灰顶栏偏笨重；内嵌视频底栏 `padding: 12px` 局促；九宫格超 9 张无 `+N` 提示；连续空行过大、话题蓝色粗字偏刺眼；紧凑引用卡 4 行文本挤压在 `140px` 内。
- **用户主页卡**：`1100px` 下 UID(`16px`)/签名(`18px`)/数据标签(`16px`) 过小且顶部挂件 `padding-top: 85px` 留白过大；`Lv6`（大圆角）与 `年度大会员`（4px 方角）相邻打架；数据块缩在中央；“最近动态”单图缩在左下角 `180×180` 留白 80%。
- **抖音 / 小红书外部卡**：`v3.32.9` 取消竖屏封面高度上限后，9:16 封面会撑出 `1770px+` 高度；重复 `.cover-badge`；图集固定 2 列在 1 张/3 张时出现缺口；Live Photo 缺直观实况标识；小红书 `.slice(0, 200)` 硬截断易切碎话题与 emoji。
- **帮助菜单 & 订阅列表**：停留在旧版渐变 + 粉红渐变大字 + 发光蓝竖条视觉；帮助菜单 `.cmd-item` 两端对齐在 `1000px` 宽下形成 `500px` 视线断层，“支持解析” 13 项在 2 列网格落单，副标题未覆盖多平台；订阅列表字号过小（`16px / 12px / 14px`）且空状态用中文斜体。

## Solution

### 一、已确认的核心视觉决策

1. **类型徽标采用「方案 A：内置化徽标」**（完整保留 `labelConfig` 群级显隐与充电专属 `⚡` 能力）：
   - **有顶部/左侧大封面的卡片**（视频、互动视频、直播、番剧/电影/纪录片、抖音视频、小红书视频）：置于**封面左上角**，采用轻量深色磨砂小胶囊（`rgba(15, 20, 28, 0.56)` + `backdrop-filter: blur(12px)` + `1px rgba(255,255,255,0.18)` 描边 + 主题色线性小图标 + `17px` 白色字），无外发光阴影。
   - **无顶部大封面的卡片**（动态、专栏、用户主页、抖音图集/Live Photo、小红书笔记、通用资源卡）：置于**卡片内部底栏右侧**（无独立底栏时置于右上角/底栏收口位），采用极浅主题色微胶囊（`rgba(主题色, 0.12)` + 主题色线性图标与文字），填平底栏右侧留白且与动态右上角装扮卡零冲突。
   - **兼容性保障**：所有可编辑卡片继续在内置后的 `.type-badge` 元素上保留 `data-layout-key="typeBadge"`，确保 `previewTemplate` 的 `injectTemplateIds`、隐藏开关与历史配置兼容不受破坏。

2. **番剧 / 电影 / 纪录片采用「完整左侧封面 + 完整右侧信息」全高左右分栏**：
   - 卡片主体改为水平 Flex（`align-items: stretch`、`padding: 24px`、`gap: 28px`）。
   - **左侧**：完整 `3:4` 竖版海报占据卡片全高（宽度约 `360px~370px`，高约 `480px~493px`，圆角 `14px` + 柔和投影），海报左上角内嵌方案 A 的磨砂类型角标（`番剧` / `电影` / `国创` / `纪录片` / `电视剧` / `综艺`）。
   - **右侧**（与左侧海报严格等高，纵向 Flex）：
     - 顶部：大标题 + 右上角独立暖琥珀色评分徽章（`★ 9.8 分`）
     - 中上：点分隔开播与集数信息（`2018年1月11日开播 · 全14话 · 日本`）+ 柔和状态与类型短胶囊（`已完结`、`治愈`、`励志`...）
     - 中部：3 列紧凑数据条（总播放 / 追番人数 / 总弹幕，等宽数字）
     - 底部（`flex: 1; min-height: 0`）：剧情简介自适应填满右侧剩余高度，超出时用 `-webkit-mask-image` 自然渐隐，确保左右底部严格齐平。

### 二、全局设计系统统一规范（`designSystem.js` & `theme.js` & `icons.js`）

1. **画布与同心圆角规范**
   - 统一预览卡片画布宽度为固定 **`1000px`**（不再根据用户名长度动态拉伸画布），超长用户名通过 `min-width: 0; overflow: hidden; text-overflow: ellipsis` 优雅省略。
   - 外框 `.container`：`padding: 20px; border-radius: 36px`；主卡 `.card`：`border-radius: 20px; padding: 0`（有全出血顶封面的卡片封面贴齐上/左/右边缘，下方 `.content` 统一 `padding: 26px 30px 24px`；无顶封面的卡片 `.content` 统一 `padding: 28px 30px 24px`），彻底消除双层 padding 错位。
   - 内嵌卡片与配图圆角收敛为 `14px` / `10px`，形成清晰同心圆角阶梯。

2. **表面材质与深浅色明度阶梯**
   - **浅色模式**：`--color-card-bg: rgba(255, 255, 255, 0.95)`、`--color-soft-bg: #F4F6FA`、`--color-soft-bg-2: #ECEFF5`、`--color-border: rgba(15, 23, 42, 0.08)`，减弱卡片染灰感。
   - **深色模式（Elevation = Lighter Surface）**：`--color-card-bg: rgba(24, 29, 38, 0.94)`、`--color-soft-bg: #222936`、`--color-soft-bg-2: #2A3242`、`--color-border: rgba(255, 255, 255, 0.09)`，彻底消除深色子卡塌陷黑洞，并将重黑阴影收敛为柔和阴影 + 1px 描边。

3. **统一线性 SVG 图标体系（去 Emoji、去厚实心块）**
   - 扩充 `src/services/imageGenerator/renderers/icons.js`，提供全套 **`1.85px` 描边线性 SVG 图标**：
     - 统计类：`play`（播放）、`danmaku`（弹幕）、`like`（点赞）、`coin`（投币）、`favorite`（收藏）、`comment`（评论）、`share`（分享）、`heart`（追番）、`fire`（人气）、`tag`（分区）、`starFill`（评分实心星）。
     - 类型/平台类：`videoCam`、`feed`、`article`、`live`、`film`、`user`、`music`、`book`、`collection`、`biliTv`、`douyin`、`xiaohongshu`、`livePhoto`、`charging`。
   - 数据栏图标统一 `20~22px`，色值弱化一级（`--color-icon` / `var(--color-subtext)` 80%），所有数值开启 `font-variant-numeric: tabular-nums`。

4. **无痕截断与排版细节**
   - 将 `.text-content.truncated`、`.orig-text.truncated`、`.article-excerpt.truncated`、`.article-body.truncated` 统一改为 **`-webkit-mask-image: linear-gradient(to bottom, #000 62%, transparent 100%)`**，移除所有基于半透明背景色的 `::after` 遮罩块。
   - 专栏 `.article-excerpt` 取消 `-webkit-line-clamp: 3` 与渐隐遮罩的叠加冲突，改为自然展示最多 4~5 行 + `mask-image` 单一柔和渐隐。
   - 为行首书名号/方括号（`《`、`【`、`「`）提供轻量视觉悬挂对齐；统一全局字体字重为 `400 / 500 / 600 / 700`（移除 `800` 及渐变字）。
   - 为所有非关键装饰图片（`.avatar-frame`、`.decoration-card`、`.orig-author-avatar`）补齐 `onerror="this.style.display='none'"` 或头像兜底。

5. **无挂件头像收紧与挂件兼容**
   - 保留 `.avatar-wrapper--dynamic.avatar-wrapper--with-frame` 的挂件贴合比例（兼容 `avatar-frame-style.test.js`）。
   - 将无挂件头像容器（`.avatar-wrapper--no-frame` 及视频/直播/外部平台默认无挂件场景）收缩至与头像本体一致的尺寸（视频/直播/外部平台 `60~64px`，动态/专栏无挂件 `72px`），左缘与标题/正文严格对齐，认证角标同步微调至贴合头像右下缘。

### 三、各类型卡片专项改动清单

| 卡片类型 | 核心改动 |
|---|---|
| **视频 / 互动视频** (`video.js`) | Full-bleed 16:9 封面 + 底部轻暗角 Scrim + 左上角方案 A 磨砂徽标 + 右下角 `分P(videos>1)` 与 `时长` 胶囊；无挂件头像对齐左缘；补齐后端已返回的 **6 项数据（播放 / 弹幕 / 点赞 / 投币 / 收藏 / 评论）**；视频简介收紧为最多 4~5 行 + `mask-image` 渐隐（可选过滤多余连续空行）。 |
| **番剧 / 电影 / 纪录片** (`bangumi.js`) | 改为 **完整左侧 3:4 海报（含左上角方案 A 徽标）+ 完整右侧信息（标题 + 暖琥珀评分 + 元信息 + 状态/风格短胶囊 + 3 列数据条 + 填满剩余高度的渐隐简介）** 全高左右分栏。 |
| **直播间** (`live.js`) | Full-bleed 16:9 封面 + 左上角方案 A 磨砂徽标 + 右上角中文状态胶囊（红点 `直播中` / 灰点 `未开播`）；作者行去掉重复英文 `LIVE/OFFLINE`；未开播时隐藏尴尬人气数（改为静默未开播提示或仅展示分区）；分区图标改用 `ICONS.tag` 替代星星。 |
| **动态 / 转发 / 充电占位** (`dynamic.js`, `media.js`) | 方案 A 类型微胶囊落底栏最右侧；底栏与专栏统一为 `分享 / 评论 / 点赞` 顺序与统一间距；话题标签柔化为浅底胶囊；连续空行折叠至最多 1 个空行；转发 `.orig-card` 改轻底引用块 + 1px 细边框（左侧可加柔和强调竖线），原动态正文提至 `24px` 高对比色；内嵌视频底栏 padding 提至 `16px 20px`；九宫格超 9 张时第 9 格叠加 `+N` 角标；`.avatar-frame` 与 `.decoration-card` 补 `onerror` 防裂图。 |
| **专栏 / Opus 文章** (`article.js`) | 方案 A 类型微胶囊落底栏右侧；底栏互动顺序与动态统一（`分享 / 评论 / 点赞`）；修复摘要 3 行省略号 + 72px 遮罩双重截断，改为 4~5 行 + `mask-image`；无挂件头像对齐左缘，与正文/封面成一条基线。 |
| **用户主页** (`user.js`) | 方案 A 类型微胶囊落顶部右侧或底栏；统一 `Lv` 与 `大会员` 徽章圆角与高度（`22~24px`, `radius: 6px`）；收紧有挂件时顶部 `padding-top`（由 `85px` 降至 `36px`）；抬升 UID(`18px`)、签名(`22px`，去掉硬编码英文双引号)；`.user-stats` 改为通栏 4 列等宽指标条 + 竖分隔线 + `28px` 大数字；“最近动态”配图由固定 `180px` 改为按张数（1/2/3）自适应的等宽网格（保持 `object-fit: cover; object-position: top`）。 |
| **抖音 / 小红书** (`douyin.js`, `xiaohongshu.js`) | 移除重复的 `.cover-badge`，统一走方案 A（视频封面左上角磨砂徽标 + 右下角时长，图集/笔记底栏右侧徽标）；**竖屏视频封面**改为“同图高斯模糊放大铺底（`4:3` 容器）+ 居中完整原比例清晰封面”或左右分栏，兼顾零白边、零裁切与高度可控；图集 `.note-image-grid` 支持 1/2/3/4+ 自适应网格；Live Photo 缩略图角落补实况同心圆 + `LIVE` 角标；抖音 `user-signature` 限制单行省略；小红书 `desc` 取消 JS 200 字硬切改由 CSS 行数 + `mask-image` 渐隐控制。 |
| **帮助菜单 & 管理面板** (`helpCard.js`) | 并入 `previewGradientModel.cjs` 统一氛围背景与深色 Elevation 阶梯；去掉粉红渐变大字与发光蓝条；指令行 `.cmd-item` 由 `space-between` 改为固定左列宽两栏网格（消除 500px 视线断层）；“支持解析”13 项按平台分组（B站 / 抖音 / 小红书）消除奇数落单，替换全部 Emoji 为线性 SVG 图标；副标题更新为覆盖多平台的表述。 |
| **订阅列表** (`subscriptionList.js`) | 并入统一氛围背景、画布宽度规范与深色阶梯；抬升正文字号（用户名 `22px`、UID `16px`、番剧标题 `20px`、计数徽章 `14px`）；去掉 `.empty-tip` 中文斜体与 `📺` Emoji；收紧外框 `#wrapper` + `.container` 双重留白。 |

## Implementation Steps

按模块拆分为 4 个有序阶段，确保每阶段均可独立验证：

1. **阶段 1：全局设计系统、图标库与渲染基础设施**
   - 扩展 `src/services/imageGenerator/renderers/icons.js`，补齐统一 1.85px 线性 SVG 图标库（统计类 + 类型/平台类）。
   - 更新 `src/utils/designSystem.js`：统一浅/深色表面与 Elevation token、同心圆角与单一内边距结构、方案 A `.type-badge--cover` / `.type-badge--inline` 样式，移除渐变标题与发光装饰。
   - 更新 `src/services/imageGenerator/core/theme.js`：锁定固定画布宽度（`1000px`）、收紧无挂件头像容器、将全部 `.truncated` 替换为 `-webkit-mask-image` 渐隐、补齐深色子卡样式与话题胶囊样式。
   - 更新 `src/services/imageGenerator/generators/previewCard.js`：按卡片类型路由方案 A 徽标渲染位置（保留 `labelConfig` 开关、充电专属 `⚡` 及 `data-layout-key="typeBadge"`）。

2. **阶段 2：B 站核心内容卡片升级**
   - `video.js`：Full-bleed 封面 + 封面角标/分P/时长 + 6 项数据（播放/弹幕/点赞/投币/收藏/评论）+ 简介行数收紧。
   - `bangumi.js`：全高左右分栏（左完整 3:4 海报含角标 + 右标题/评分/元信息/标签/数据/简介）。
   - `live.js`：Full-bleed 封面 + 中文状态胶囊 + 离线人气隐藏 + 分区图标修正。
   - `dynamic.js`、`article.js`、`components/media.js`、`components/richtext.js`：统一底栏顺序与间距、挂件/装扮 `onerror` 防裂图、转发卡轻量化与原动态提权、专栏摘要防双重截断、九宫格超 9 张 `+N`、连续空行折叠。
   - `user.js`：头部比例与徽章圆角统一、通栏数据条、最近动态自适应配图网格。

3. **阶段 3：外部平台卡片与工具类卡片升级**
   - `douyin.js` & `xiaohongshu.js`：去重复 `.cover-badge`、竖屏封面模糊氛围底防超长、图集 1/2/3/4 自适应、Live Photo 实况标识、签名与描述优雅截断。
   - `helpCard.js` & `subscriptionList.js`：并入统一背景与深色体系、两栏网格消除指令行空白沟壑、支持解析按平台分组、抬升订阅列表字号并去除中文斜体与 Emoji。

4. **阶段 4：单元测试同步、实图回归与文档图更新**
   - 同步受预期样式改动影响的单元测试（如 `embedded-resource-card-style.test.js`、`opus-link-card-style.test.js`、`preview-layout-video-rendering.test.js` 等），新增针对方案 A 徽标位置、视频 6 项统计、挂件 `onerror` 降级、图集自适应网格的断言。
   - 运行 `npm test -- test/unit/rendering test/unit/preview-template test/unit/preview-layout`。
   - 使用用户提供的 10 组真实 B 站链接 + 外部平台/帮助菜单/订阅列表 mock 批量生成浅色 & 深色实图至 `test/output/` 并逐张视觉验收。
   - 验收通过后，按需刷新 `docs/images/`（供 README 展示）。

## Risks and Mitigations

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| `previewTemplate` 节点映射与历史配置兼容 | 移动 `.type-badge` 进 `.card` 后，若丢失 `data-layout-key="typeBadge"` 会导致自定义模板无法控制显隐或位置 | 所有可编辑类型的内置徽标均严格保留 `data-layout-key="typeBadge"`；保持 `previewTemplate/schema.js` 的角色列表不变，并通过 `test/unit/preview-template` 与 `preview-template-rendering.test.js` 回归验证。 |
| 历史样式单测强耦合具体 CSS 像素值 | `avatar-frame-style.test.js`、`theme-image-crop-style.test.js`、`embedded-resource-card-style.test.js`、`opus-link-card-style.test.js` 对部分选择器做了字面匹配 | 保留动态有挂件头像的贴合比例与多图 `object-position: top` 契约；深色子卡通过修改 `--color-soft-bg` token 解决，尽量不破坏紧凑卡既定高度包络；确需调整的样式同步更新对应单测并说明理由。 |
| 番剧/电影右侧简介极长或极短时与左侧海报失衡 | 极短简介可能造成右侧下方留白偏多，极长简介若未正确处理 padding 会在截断边缘露半截字 | 右侧采用等高 Flex 布局将简介区设为 `flex: 1; min-height: 0`，内边距放在外层容器而非 `max-height` 滚动层上，确保 `mask-image` 渐隐自然且不露残字；简介为空时将统计区自然贴底保持均衡。 |
| 抖音/小红书外部封面横竖混杂 | 横版 16:9 封面若误走竖版模糊底容器会出现上下黑边 | 在渲染时结合图片自然比例或通过 CSS/JS 检测区分竖版（`height > width`）与横版，横版保持常规 16:9 / 原比例铺满，仅竖版启用模糊氛围底或左右分栏。 |
| Emoji 字体与自定义字体兼容 | 正文中的用户自发 Emoji 仍需正常显示 | 仅将 UI 铬元素（徽标、图标、帮助列表）替换为线性 SVG，保留 `PREVIEW_FONT_FALLBACK_CHAIN` 中的 `Noto Color Emoji` 与 B 站富文本表情管线不变。 |

## Testing Strategy

1. **自动化单元测试**
   ```bash
   npm test -- test/unit/rendering test/unit/preview-template test/unit/preview-layout
   ```
   必要时补跑外部解析与全量单测，确认零回归。

2. **真实链接视觉验收（浅色 + 深色）**
   使用 `test/tools/preview-lab.js` 或批量验证脚本重跑全部 10 组真实 B 站链接（用户、视频、视频动态、图文动态、转发动态、直播间、Opus 专栏、番剧 `ss`/`md`、电影 `ep`），外加抖音视频（横/竖版）、抖音图集/Live Photo、小红书图文/视频、帮助菜单、管理面板、订阅列表，逐张目视检查：
   - 浅色与深色对比度、子卡明度层级、无痕截断渐隐
   - 封面/头像/标题左对齐基线与同心圆角
   - `labelConfig` 开关关闭与充电专属 `⚡` 状态
   - 番剧/电影全高左图右文等高对齐与超长简介截断
   - 挂件图片断链时的无裂图降级表现

## Completion Record

- **Completion date**: 2026-12-23
- **Delivered changes & final acceptance refinements**:
  - Completed the system-wide preview and utility card UI redesign across Bilibili, Douyin, Xiaohongshu, help/admin, and subscription list cards.
  - Followed up with the unified top strip (`card-top-strip`) using neutral linear icons and source platform labels across all card types (`0px` vertical icon-text center offset verified).
  - Removed redundant internal horizontal dividers inside card content areas; softened light-mode top-strip divider to `rgba(15, 23, 42, 0.045)`.
  - Added top-aligned crop (`object-position: top`) and subtle `1px solid var(--color-border)` frame for external platform note thumbnails.
  - Refreshed `docs/images/` and `README.md` preview showcase.
- **Verification**:
  - `npm test` passed across rendering, preview-template, preview-layout, links, preview, user-card emoji, and commands suites.
  - Live Bilibili, Douyin, and Xiaohongshu visual checks passed (light and dark modes).
