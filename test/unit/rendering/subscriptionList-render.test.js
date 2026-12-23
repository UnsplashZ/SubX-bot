'use strict'

const assert = require('assert')

const { buildSubscriptionListHtml, renderUserCards } = require('../../../src/services/imageGenerator/generators/subscriptionList')
const { buildPreviewGradientLayers } = require('../../../src/shared/previewGradientModel.cjs')
const ICONS = require('../../../src/services/imageGenerator/renderers/icons')

describe('subscription list image rendering', () => {
    it('renders verify badge markup and avatar fallback handler', () => {
        const html = renderUserCards([
            {
                uid: '123',
                name: '认证用户',
                face: '',
                officialVerify: {
                    type: 1,
                    desc: '机构认证'
                }
            }
        ], true)

        assert.match(html, /author-verify-badge/)
        assert.match(html, /onerror=/)
        assert.match(html, /UID:123/)
    })

    it('renders readable user and bangumi details with a line icon on a 1000px canvas', () => {
        const html = buildSubscriptionListHtml({
            users: [{ uid: 123, name: '用户' }],
            bangumis: [{ title: '番剧 <特别篇>' }]
        })
        assert.match(html, /body\s*\{[^}]*width: 1000px/)
        assert.doesNotMatch(html, /border-radius:\s*(36|20)px/)
        assert.match(html, /\.user-card, \.bangumi-card\s*\{[^}]*border-radius: var\(--radius-lg\)/)
        assert.match(html, /\.empty-tip\s*\{[^}]*border-radius: var\(--radius-lg\)/)
        assert.match(html, /\.header h1\s*\{[^}]*font-size: 34px;[^}]*font-weight: 700/)
        assert.doesNotMatch(html, /background-clip:\s*text/)
        assert.match(html, /\.section-title\s*\{[^}]*font-size: 22px/)
        assert.match(html, /\.count-badge\s*\{[^}]*font-size: 14px/)
        assert.match(html, /\.user-name\s*\{[^}]*font-size: 22px;[^}]*font-weight: 600/)
        assert.match(html, /\.uid\s*\{[^}]*font-size: 16px;[^}]*font-family: monospace;[^}]*tabular-nums/)
        assert.match(html, /\.avatar\s*\{[^}]*width: 64px;[^}]*height: 64px/)
        assert.match(html, /\.bangumi-title\s*\{[^}]*font-size: 20px/)
        assert.ok(html.includes('<span class="bangumi-icon">' + ICONS.bangumi + '</span>'))
        assert.ok(html.includes('番剧 &lt;特别篇&gt;'))
        assert.doesNotMatch(html, /\p{Extended_Pictographic}/u)
    })

    it('uses the configured preview atmosphere and elevated night surfaces', () => {
        const html = buildSubscriptionListHtml({ users: [], bangumis: [] }, {
            isNight: true, color1: '#102030', color2: '#445566'
        })
        const { atmosphereLayer, overlayLayer } = buildPreviewGradientLayers({
            isNight: true, accentColor1: '#102030', accentColor2: '#445566'
        })
        assert.ok(html.includes('<body class="theme-dark">'))
        assert.ok(html.includes('id="wrapper" class="container gradient-bg"'))
        assert.ok(html.includes('--gradient-atmosphere: ' + atmosphereLayer))
        assert.ok(html.includes('--gradient-overlay: ' + overlayLayer))
        assert.match(html, /\.theme-dark\s*\{[^}]*--color-soft-bg: #222936/)
        assert.match(html, /\.empty-tip\s*\{[^}]*background: var\(--color-soft-bg\)/)
        assert.doesNotMatch(html, /font-style:\s*italic/)
        assert.ok(html.includes('暂无用户订阅'))
        assert.doesNotMatch(html, /账户关注列表|本群订阅 \(番剧\)/)
    })

    it('honors UID visibility for both lists and distinguishes empty follows from omitted follows', () => {
        const users = [{ uid: '345', name: '用户 <甲>' }]
        const html = buildSubscriptionListHtml({
            users, bangumis: [], accountFollows: users, accountFollowsTitle: '分组 & 关注'
        }, { show_id: false, title: '订阅 <测试>' })
        assert.ok(html.includes('订阅 &lt;测试&gt;'))
        assert.ok(html.includes('分组 &amp; 关注'))
        assert.strictEqual(html.match(/用户 &lt;甲&gt;/g).length, 2)
        assert.doesNotMatch(html, /UID:/)
        const empty = buildSubscriptionListHtml({ users: [], bangumis: [], accountFollows: [] })
        assert.ok(empty.includes('暂无关注'))
    })
})
