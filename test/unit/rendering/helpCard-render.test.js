'use strict'

const assert = require('assert')
const { buildHelpCardHtml } = require('../../../src/services/imageGenerator/generators/helpCard')
const ICONS = require('../../../src/services/imageGenerator/renderers/icons')
const { buildPreviewGradientLayers } = require('../../../src/shared/previewGradientModel.cjs')

describe('help card image rendering', () => {
    it('shares the outer corners and derives the platform item radius from its inset', () => {
        const html = buildHelpCardHtml('user')
        assert.ok(html.includes('--corner-shape: superellipse(1.6);'))
        assert.ok(html.includes('--corner-offset-factor: 1.433;'))
        assert.ok(html.includes('--radius-container: calc(var(--radius-card) + var(--spacing-container) * var(--corner-offset-factor));'))
        assert.doesNotMatch(html, /border-radius:\s*(36|20)px/)
        assert.match(html, /\.cmd-item\s*\{[^}]*border-radius: var\(--radius-md\)/)
        assert.match(html, /\.platform-group\s*\{[^}]*padding: var\(--spacing-inset\)[^}]*border-radius: var\(--radius-lg\)/)
        assert.match(html, /\.link-item\s*\{[^}]*border-radius: var\(--radius-inset\)/)
    })

    for (const type of ['user', 'admin']) {
        for (const isNight of [false, true]) {
            const theme = isNight ? 'dark' : 'light'
            it('uses the ' + theme + ' preview background and aligned command grid for ' + type, () => {
                const html = buildHelpCardHtml(type, { isNight })
                const { atmosphereLayer, overlayLayer } = buildPreviewGradientLayers({ isNight })
                assert.ok(html.includes('<body class="theme-' + theme + '">'))
                assert.ok(html.includes('--gradient-atmosphere: ' + atmosphereLayer))
                assert.ok(html.includes('--gradient-overlay: ' + (overlayLayer || 'none')))
                assert.match(html, /class="container gradient-bg"/)
                assert.match(html, /\.header h1\s*\{[^}]*font-weight: 700/)
                assert.doesNotMatch(html, /background-clip:\s*text|text-fill-color:\s*transparent/)
                assert.match(html, /\.cmd-item\s*\{[^}]*display: grid;[^}]*grid-template-columns: 400px minmax\(0, 1fr\)/)
                assert.match(html, /\.cmd-code\s*\{[^}]*justify-self: start/)
                assert.match(html, /\.cmd-desc\s*\{[^}]*text-align: left/)
                assert.doesNotMatch(html, /\p{Extended_Pictographic}/u)
            })
        }
    }

    it('groups supported formats by platform and uses line icons for each group and item', () => {
        const html = buildHelpCardHtml('user')
        assert.ok(html.includes('B站 / 抖音 / 小红书 链接解析 &amp; 订阅助手'))
        assert.strictEqual(html.match(/class="cmd-item"/g).length, 10)
        assert.ok(html.includes('/取消订阅番剧 &lt;season_id&gt;'))
        assert.match(html, /class="cmd-tag tag-admin">群管/)
        const groups = html.split('<div class="platform-group">').slice(1)
        assert.strictEqual(groups.length, 3)
        const platforms = [
            [ICONS.biliTv, '哔哩哔哩', 'Opus图文', 12],
            [ICONS.douyin, '抖音', 'Live Photo', 3],
            [ICONS.xiaohongshu, '小红书', '视频笔记', 2]
        ]
        platforms.forEach(([icon, name, format, count], index) => {
            const group = groups[index]
            assert.ok(group.includes(icon + name))
            assert.ok(group.includes(format))
            assert.strictEqual(group.match(/class="link-item"><svg [^>]*stroke-width="1\.85"/g).length, count)
        })
    })

    it('keeps admin and root commands in their respective permission sections', () => {
        const html = buildHelpCardHtml('admin')
        assert.ok(html.includes('<h1>管理面板</h1>'))
        const [admin, root] = html.split('系统菜单<span class="cmd-tag tag-root">Root</span>')
        assert.match(admin, /管理员菜单<span class="cmd-tag tag-admin">群管/)
        assert.strictEqual(admin.match(/class="cmd-item"/g).length, 11)
        assert.ok(admin.includes('/设置 关注同步 &lt;添加|删除&gt; &lt;分组&gt;'))
        assert.strictEqual(root.match(/class="cmd-item"/g).length, 5)
        assert.ok(root.includes('/设置 轮询 &lt;秒数&gt;'))
    })
})
