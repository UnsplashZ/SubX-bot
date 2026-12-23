const browserManager = require('../core/browser')
const { isNightMode, getPreviewGradientBaseColors } = require('../core/theme')
const { escapeHtml, getCustomFonts } = require('../core/formatters')
const { generateUnifiedCSS } = require('../../../utils/designSystem')
const { buildPreviewGradientLayers } = require('../../../shared/previewGradientModel.cjs')
const ICONS = require('../renderers/icons')
const { renderVerifyBadge } = require('../renderers/components/verifyBadge')

const DEFAULT_AVATAR_URL = 'https://i0.hdslb.com/bfs/face/member/noface.jpg'

function resolveAvatarSrc(user) {
    const face = String(user?.face || '').trim()
    return face || DEFAULT_AVATAR_URL
}

function renderUserCards(users, show_id) {
    return users.map((u) => `
        <div class="user-card">
            <div class="avatar-container">
                <img
                    src="${escapeHtml(resolveAvatarSrc(u))}"
                    class="avatar"
                    crossorigin="anonymous"
                    onerror="this.onerror=null;this.src='${DEFAULT_AVATAR_URL}'"
                >
                ${renderVerifyBadge(u?.officialVerify?.type)}
            </div>
            <div class="user-info">
                <div class="user-name-row">
                    <span class="user-name">${escapeHtml(u.name)}</span>
                </div>
                <div class="user-details">
                    ${show_id ? `<span class="uid">UID:${escapeHtml(String(u.uid))}</span>` : ''}
                </div>
            </div>
        </div>
    `).join('')
}

function renderUserSection(title, users, showId, emptyText) {
    return `
        <div class="section">
            <div class="section-title">
                ${escapeHtml(title)}
                <span class="count-badge">${users.length}</span>
            </div>
            ${users.length
                ? `<div class="user-list">${renderUserCards(users, showId)}</div>`
                : `<div class="empty-tip">${emptyText}</div>`}
        </div>
    `
}

function renderBangumiSection(bangumis) {
    if (!bangumis.length) return ''

    return `
        <div class="section">
            <div class="section-title">
                本群订阅 (番剧)
                <span class="count-badge">${bangumis.length}</span>
            </div>
            <div class="bangumi-list">
                ${bangumis.map(bangumi => `
                    <div class="bangumi-card">
                        <span class="bangumi-icon">${ICONS.bangumi}</span>
                        <span class="bangumi-title">${escapeHtml(bangumi.title)}</span>
                    </div>
                `).join('')}
            </div>
        </div>
    `
}

function buildSubscriptionListHtml(data, {
    isNight = false,
    color1,
    color2,
    fonts = {},
    show_id = true,
    title = '订阅列表'
} = {}) {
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
    const follows = data.accountFollows == null
        ? ''
        : renderUserSection(data.accountFollowsTitle || '账户关注列表', data.accountFollows, show_id, '暂无关注')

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
            .section:last-child {
                margin-bottom: 0;
            }
            .count-badge {
                padding: 2px 10px;
                font-size: 14px;
                font-weight: 600;
                color: var(--color-subtext);
                background: var(--color-soft-bg);
                border-radius: 999px;
            }
            .user-list, .bangumi-list {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 14px;
            }
            .user-card, .bangumi-card {
                display: flex;
                align-items: center;
                min-width: 0;
                gap: 16px;
                padding: 14px;
                background: var(--color-soft-bg);
                border: 1px solid var(--color-border);
                border-radius: 14px;
            }
            .avatar-container {
                position: relative;
                flex-shrink: 0;
            }
            .avatar {
                display: block;
                width: 64px;
                height: 64px;
                border-radius: 50%;
                object-fit: cover;
            }
            .author-verify-badge {
                position: absolute;
                right: -2px;
                bottom: -2px;
                width: 20px;
                height: 20px;
            }
            .author-verify-icon {
                width: 100%;
                height: 100%;
                display: block;
            }
            .user-info {
                min-width: 0;
            }
            .user-name, .uid, .bangumi-title {
                display: block;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .user-name {
                font-size: 22px;
                font-weight: 600;
            }
            .uid {
                margin-top: 4px;
                color: var(--color-subtext);
                font-size: 16px;
                font-family: monospace;
                font-variant-numeric: tabular-nums;
            }
            .bangumi-icon {
                display: flex;
                flex-shrink: 0;
                font-size: 22px;
                color: var(--color-secondary);
            }
            .bangumi-title {
                font-size: 20px;
                font-weight: 500;
            }
            .empty-tip {
                text-align: center;
                font-size: 18px;
                color: var(--color-muted);
                padding: 20px;
                background: var(--color-soft-bg);
                border: 1px dashed var(--color-border);
                border-radius: 14px;
            }
        </style>
    </head>
    <body class="${themeClass}">
        <div id="wrapper" class="container gradient-bg">
            <div class="card">
                <div class="header">
                    <h1>${escapeHtml(title)}</h1>
                </div>
                ${renderUserSection('本群订阅 (用户)', data.users, show_id, '暂无用户订阅')}
                ${renderBangumiSection(data.bangumis)}
                ${follows}
            </div>
        </div>
    </body>
    </html>`
}

async function generateSubscriptionList(data, groupId, show_id = true, title = '订阅列表') {
    await browserManager.init()
    const page = await browserManager.createPage({ width: 1000, height: 1000, deviceScaleFactor: 1.2 })
    try {
        await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')
        const html = buildSubscriptionListHtml(data, {
            isNight: isNightMode(groupId),
            ...getPreviewGradientBaseColors(),
            fonts: getCustomFonts(),
            show_id,
            title
        })
        await page.setContent(html)
        const wrapper = await page.$('#wrapper')
        const buffer = await wrapper.screenshot({ type: 'png', omitBackground: true })
        return buffer.toString('base64')
    } finally {
        await browserManager.closePage(page)
    }
}

module.exports = {
    generateSubscriptionList,
    buildSubscriptionListHtml,
    renderUserCards
}
