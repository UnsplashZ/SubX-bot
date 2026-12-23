const browserManager = require('../core/browser')
const { isNightMode, getPreviewGradientBaseColors } = require('../core/theme')
const { escapeHtml, getCustomFonts } = require('../core/formatters')
const { generateUnifiedCSS } = require('../../../utils/designSystem')
const { buildPreviewGradientLayers } = require('../../../shared/previewGradientModel.cjs')
const ICONS = require('../renderers/icons')

const USER_COMMANDS = [
    ['发送 B 站链接', '解析视频/动态/直播等内容'],
    ['/订阅列表', '查看本群订阅 & 账户关注']
]

const SUBSCRIPTION_COMMANDS = [
    ['/订阅用户 <uid>', '订阅用户（动态+直播）'],
    ['/订阅番剧 <season_id>', '订阅番剧新剧集更新'],
    ['/取消订阅用户 <uid>', '取消用户订阅'],
    ['/取消订阅番剧 <season_id>', '取消番剧订阅'],
    ['/查询订阅 <uid|用户名>', '立即检查某用户动态']
]

const PANEL_COMMANDS = [
    ['/菜单', '显示用户帮助菜单'],
    ['/设置 帮助', '显示管理配置面板'],
    ['/管理 帮助', '显示管理指令说明']
]

const ADMIN_COMMANDS = [
    ['/设置 功能 <开|关>', '开关Bot权限'],
    ['/设置 功能 抖音 <开|关>', '开关本群抖音解析'],
    ['/设置 功能 小红书 <开|关>', '开关本群小红书解析'],
    ['/设置 关注同步 <开|关>', '开启/关闭关注同步功能'],
    ['/设置 关注同步 <添加|删除> <分组>', '管理同步的 B 站关注分组'],
    ['/设置 推送AT全体 <开|关>', '订阅/同步推送时 @全体成员'],
    ['/设置 黑名单 <操作>', '管理/查看黑名单'],
    ['/设置 标签 <操作>', '设置解析标签'],
    ['/设置 深色模式', '配置深色模式'],
    ['/设置 冷却 <秒数>', '设置相同链接解析冷却'],
    ['/设置 显示UID <开|关>', '开关订阅列表UID']
]

const ROOT_COMMANDS = [
    ['/设置 登录', '获取二维码 (支持自动验证)'],
    ['/设置 验证 <key>', '手动验证登录状态 (超时可用)'],
    ['/管理 <群列表|清理>', '查看状态或清理群数据'],
    ['/设置 管理员 <添加|移除>', '设置本群管理员'],
    ['/设置 轮询 <秒数>', '设置轮询间隔']
]

const ADMIN_TAG = '<span class="cmd-tag tag-admin">群管</span>'
const ROOT_TAG = '<span class="cmd-tag tag-root">Root</span>'

function renderCommands(title, commands, tag = '') {
    return `
        <div class="section">
            <div class="section-title">${title}${tag}</div>
            <div class="cmd-list">
                ${commands.map(([code, description]) => `
                    <div class="cmd-item">
                        <span class="cmd-code">${escapeHtml(code)}</span>
                        <span class="cmd-desc">${escapeHtml(description)}</span>
                    </div>
                `).join('')}
            </div>
        </div>
    `
}

function renderPlatform(title, icon, items) {
    return `
        <div class="platform-group">
            <div class="platform-title">${icon}${title}</div>
            <div class="platform-items">
                ${items.map(([symbol, label]) => `<span class="link-item">${symbol}${label}</span>`).join('')}
            </div>
        </div>
    `
}

function renderUserHelp() {
    return `
        ${renderCommands('用户指令', USER_COMMANDS)}
        ${renderCommands('管理指令', SUBSCRIPTION_COMMANDS, ADMIN_TAG)}
        ${renderCommands('控制面板', PANEL_COMMANDS)}
        <div class="section">
            <div class="section-title">支持解析</div>
            <div class="platform-list">
                ${renderPlatform('哔哩哔哩', ICONS.biliTv, [
                    [ICONS.video, '视频 (BV/av)'],
                    [ICONS.bangumi, '番剧 (ss/ep)'],
                    [ICONS.article, '专栏文章 (cv)'],
                    [ICONS.live, '直播间 (live)'],
                    [ICONS.dynamic, '动态 / Opus图文'],
                    [ICONS.collection, '收藏夹 / 文集 / 合集'],
                    [ICONS.audio, '音频 / 歌单'],
                    [ICONS.topic, '话题'],
                    [ICONS.note, '笔记'],
                    [ICONS.course, '课程 / 互动视频'],
                    [ICONS.link, '短链 (b23.tv)'],
                    [ICONS.miniapp, '小程序分享']
                ])}
                ${renderPlatform('抖音', ICONS.douyin, [
                    [ICONS.video, '视频'],
                    [ICONS.collection, '图集'],
                    [ICONS.livePhoto, 'Live Photo']
                ])}
                ${renderPlatform('小红书', ICONS.xiaohongshu, [
                    [ICONS.note, '图文笔记'],
                    [ICONS.video, '视频笔记']
                ])}
            </div>
        </div>
    `
}

function buildHelpCardHtml(type = 'user', { isNight = false, color1, color2, fonts = {} } = {}) {
    const themeClass = isNight ? 'theme-dark' : 'theme-light'
    const { atmosphereLayer, overlayLayer } = buildPreviewGradientLayers({
        accentColor1: color1,
        accentColor2: color2,
        isNight
    })
    const baseCss = generateUnifiedCSS({
        gradientAtmosphere: atmosphereLayer,
        gradientOverlay: overlayLayer,
        gradientMix: [overlayLayer, atmosphereLayer].filter(Boolean).join(', ')
    }, { width: 1000 }, { customFontsCss: fonts.css, customFontFamilies: fonts.families })
    const isAdmin = type === 'admin'
    const content = isAdmin
        ? renderCommands('管理员菜单', ADMIN_COMMANDS, ADMIN_TAG) + renderCommands('系统菜单', ROOT_COMMANDS, ROOT_TAG)
        : renderUserHelp()

    return `<!DOCTYPE html>
    <html lang="zh-CN">
    <head>
        <meta charset="UTF-8">
        ${baseCss}
        <style>
            .theme-light {
                --color-card-bg: rgba(255, 255, 255, 0.95);
                --color-soft-bg: #F4F6FA;
                --color-border: rgba(15, 23, 42, 0.08);
                --color-text: #161B24;
                --color-subtext: #5A6473;
                --color-muted: #8A94A6;
            }
            .theme-dark {
                --color-card-bg: rgba(24, 29, 38, 0.94);
                --color-soft-bg: #222936;
                --color-border: rgba(255, 255, 255, 0.09);
                --color-text: #ECEFF4;
                --color-subtext: #9AA4B4;
                --color-muted: #6C7688;
            }
            .container {
                display: block;
                padding: 20px;
                border-radius: 36px;
                font-variant-numeric: tabular-nums;
            }
            .card {
                padding: 30px 32px;
                border-radius: 20px;
                color: var(--color-text);
            }
            .header {
                margin-bottom: 24px;
                padding-bottom: 20px;
                border-bottom: 1px solid var(--color-border);
            }
            .header h1 {
                margin: 0;
                color: var(--color-text);
                font-size: 34px;
                font-weight: 700;
            }
            .section-title {
                font-size: 22px;
                margin-bottom: 14px;
            }
            .subtitle {
                margin-top: 6px;
                color: var(--color-subtext);
                font-size: 20px;
            }
            .cmd-list {
                display: grid;
                gap: 8px;
            }
            .cmd-item {
                display: grid;
                grid-template-columns: 400px minmax(0, 1fr);
                gap: 20px;
                align-items: center;
                padding: 10px 16px;
                background: var(--color-soft-bg);
                border-radius: 10px;
            }
            .cmd-code {
                justify-self: start;
                overflow-wrap: anywhere;
                padding: 5px 10px;
                border-radius: 8px;
                background: rgba(0, 140, 190, 0.08);
                color: #066C92;
                font: 600 19px/1.4 'Consolas', 'Monaco', monospace;
            }
            .theme-dark .cmd-code {
                color: #88DDFF;
                background: rgba(96, 214, 255, 0.1);
            }
            .cmd-desc {
                text-align: left;
                color: var(--color-subtext);
                font-size: 18px;
            }
            .cmd-tag {
                padding: 2px 9px;
                border: 1px solid currentColor;
                border-radius: 999px;
                font-size: 14px;
                font-weight: 600;
            }
            .tag-admin { color: #066C92; }
            .tag-root { color: #B83D50; }
            .theme-dark .tag-admin { color: #88DDFF; }
            .theme-dark .tag-root { color: #FF99A5; }
            .platform-list {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 12px;
            }
            .platform-group {
                padding: 14px;
                border: 1px solid var(--color-border);
                border-radius: 14px;
            }
            .platform-group:first-child {
                grid-column: 1 / -1;
            }
            .platform-title, .link-item {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .platform-title {
                margin-bottom: 10px;
                font-size: 19px;
                font-weight: 600;
            }
            .platform-items {
                display: flex;
                gap: 8px;
            }
            .platform-group:first-child .platform-items {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
            }
            .link-item {
                flex: auto;
                background: var(--color-soft-bg);
                color: var(--color-subtext);
                padding: 8px 10px;
                font-size: 16px;
                border-radius: 10px;
            }
            .platform-list svg {
                width: 20px;
                height: 20px;
                flex-shrink: 0;
                color: var(--color-secondary);
            }
            .footer {
                color: var(--color-muted);
                opacity: 1;
                line-height: 1.6;
            }
        </style>
    </head>
    <body class="${themeClass}">
        <div class="container gradient-bg">
            <div class="card">
                <div class="header">
                    <h1>${isAdmin ? '管理面板' : 'SubX Bot'}</h1>
                    <div class="subtitle">${isAdmin ? '系统配置与权限管理' : 'B站 / 抖音 / 小红书 链接解析 &amp; 订阅助手'}</div>
                </div>
                ${content}
                <div class="footer">
                    <div>输入指令（不带参数）即可获取指令帮助</div>
                    <div>Powered by SubX</div>
                </div>
            </div>
        </div>
    </body>
    </html>`
}

async function generateHelpCard(type = 'user', groupId) {
    return browserManager.withRetry(async () => {
        await browserManager.init()
        const page = await browserManager.createPage({ width: 1000, height: 1500, deviceScaleFactor: 1.2 })
        try {
            const html = buildHelpCardHtml(type, {
                isNight: isNightMode(groupId),
                ...getPreviewGradientBaseColors(),
                fonts: getCustomFonts()
            })
            await page.setContent(html)
            const container = await page.$('.container')
            const buffer = await container.screenshot({ type: 'png', omitBackground: true })
            return buffer.toString('base64')
        } finally {
            await browserManager.closePage(page)
        }
    })
}

module.exports = { generateHelpCard, buildHelpCardHtml }
