const assert = require('node:assert/strict')
const config = require('../../../src/config')
const { renderLegacyPreviewBody } = require('../../../src/services/imageGenerator/generators/previewCard')
const { calculateViewport, getTypeConfig } = require('../../../src/services/imageGenerator/core/theme')
const { renderMediaHtml } = require('../../../src/services/imageGenerator/renderers/components/media')
const { parseRichText } = require('../../../src/services/imageGenerator/renderers/components/richtext')
const ICONS = require('../../../src/services/imageGenerator/renderers/icons')

function render(type, data, groupId = null) {
    const payload = { type, data }
    return renderLegacyPreviewBody(type, payload, groupId, true, getTypeConfig(type, payload))
}

describe('preview card content', function () {
    it('starts each Bilibili card with one type and platform strip', function () {
        const types = ['video', 'interactive_video', 'dynamic', 'article', 'live', 'user',
            'favorite_list', 'audio', 'audio_list', 'topic', 'channel_series', 'article_list', 'note', 'cheese_video', 'unknown']
        const seasons = [[1, '番剧'], [2, '电影'], [3, '纪录片'], [4, '国创'], [5, '电视剧'], [7, '综艺']]
        const cases = [
            ...types.map(type => [type, {}]),
            ...seasons.map(([season_type, label]) => ['bangumi', { season_type }, label])
        ]
        for (const [type, data, label] of cases) {
            const html = render(type, data)
            const current = getTypeConfig(type, { data })
            assert.deepEqual(current.platform, { key: 'bilibili', label: '哔哩哔哩', icon: ICONS.biliTv })
            assert.match(html, /^<div class="card[^"]*"[^>]*>\s*<div class="type-badge card-top-strip"/, type)
            assert.equal(html.match(/class="type-badge card-top-strip"/g).length, 1)
            assert.ok(html.includes(`<span class="badge-label">${label || current.label}</span>`))
            assert.ok(html.includes(`<span class="platform-icon">${ICONS.biliTv}</span>`))
            assert.match(html, /class="platform-label">哔哩哔哩<\/span>/)
            assert.doesNotMatch(html, /card-badge-bar|type-badge--|charging-mark/)
        }
    })

    it('respects per-group switches for charging, interactive and season badges', function () {
        const state = config.__getMutableCompatStateForTests()
        const original = state.groupConfigs
        state.groupConfigs = {
            101: { labelConfig: { video: false, movie: true, bangumi: false } },
            102: { labelConfig: { video: true, movie: false, interactive_video: false } }
        }
        try {
            const data = { is_charging_arc: true }
            assert.doesNotMatch(render('video', data, '101'), /type-badge|charging-mark/)
            assert.match(render('video', data, '102'), /card-top-strip[\s\S]+charging-mark[\s\S]+<span>充电专属<\/span>[\s\S]+platform-label[\s\S]+cover-container/)
            assert.match(render('interactive_video', {}, '101'), /class="badge-label">互动视频<\/span>/)
            assert.doesNotMatch(render('interactive_video', {}, '102'), /type-badge/)
            assert.match(render('bangumi', { season_type: 2 }, '101'), /card-top-strip[\s\S]+电影[\s\S]+season-layout/)
            assert.doesNotMatch(render('bangumi', { season_type: 2 }, '102'), /type-badge/)
        } finally {
            state.groupConfigs = original
        }
    })

    it('shows parts and duration once, preserving zero and absent counters', function () {
        const stat = { view: 1, danmaku: 0, like: 3, coin: 4, favorite: 5, reply: 6 }
        const html = render('video', { videos: 3, duration: 125, stat })
        assert.match(html, /cover-bottom-right[\s\S]+3P[\s\S]+2:05[\s\S]+class="content"/)
        assert.doesNotMatch(html, /时长/)
        const values = [...html.matchAll(/<\/svg> (\d+)<\/span>/g)].map(match => Number(match[1]))
        assert.deepEqual(values, [1, 0, 3, 4, 5, 6])
        const partial = render('video', { videos: 1 })
        assert.doesNotMatch(partial, /cover-bottom-right/)
        assert.equal(partial.match(/class="stat-item"/g).length, 3)
    })

    it('omits missing scores and hides stale popularity for offline rooms', function () {
        const data = { rating: { score: 'N/A' }, season_type: 3, styles: ['历史'], areas: [{ name: '中国' }] }
        assert.doesNotMatch(render('bangumi', data), /season-rating|N\/A/)
        data.rating.score = 9.8
        assert.match(render('bangumi', data), /season-rating[\s\S]*9\.8<small>分/)
        const finishedBangumi = render('bangumi', {
            season_type: 1,
            publish: { release_date_show: '2018年1月11日', is_finish: 1 },
            new_ep: { desc: '已完结, 全14话' },
            areas: [{ name: '日本' }],
            styles: ['治愈']
        })
        assert.equal(finishedBangumi.match(/已完结/g).length, 1)
        assert.match(finishedBangumi, /2018年1月11日开播 · 全14话 · 日本/)
        assert.match(finishedBangumi, /追番人数/)
        const movie = render('bangumi', {
            season_type: 2,
            publish: { release_date_show: '2014年11月7日', is_finish: 1 },
            areas: [{ name: '美国' }],
            styles: ['科幻']
        })
        assert.match(movie, /2014年11月7日上映/)
        assert.doesNotMatch(movie, /season-state|已完结/)
        assert.match(movie, /追剧人数/)
        const room = { room_info: { area_name: '音乐', live_status: 0 }, watched_show: { text_large: '999人看过' } }
        const offline = render('live', room)
        assert.match(offline, /data-layout-key="liveBadge">未开播/)
        assert.ok(offline.includes(ICONS.tag))
        assert.doesNotMatch(offline, /999人看过/)
        room.room_info.live_status = 1
        assert.match(render('live', room), /直播中[\s\S]+999人看过/)
    })

    it('keeps charging placeholders, decorations and profile media inside the card', function () {
        const item = {
            basic: { is_only_fans: true },
            modules: { module_dynamic: { major: { type: 'MAJOR_TYPE_BLOCKED' } } }
        }
        assert.match(render('dynamic', { item }), /card-top-strip[\s\S]+charging-mark[\s\S]+charging-blocked-panel[\s\S]+action-bar/)
        item.modules.module_author = { pendant: { image: 'frame' }, decoration_card: { card_url: 'card' } }
        item.modules.module_dynamic.major = { draw: { items: [{ src: 'one' }, { src: 'two' }] } }
        item.orig = { modules: { module_dynamic: { desc: { text: '正文' } } } }
        const dynamic = render('dynamic', { item })
        const article = render('article', { author_pendant_url: 'frame', author_card_url: 'card' })
        const user = render('user', { name: '长名字'.repeat(100), pendant: { image: 'frame' }, dynamic: item })
        for (const html of [dynamic, article, user]) {
            assert.match(html, /class="avatar-frame[^"]*"[^>]*onerror="this.style.display='none'"/)
        }
        for (const html of [dynamic, article]) {
            assert.match(html, /class="decoration-card"[^>]*onerror="this.style.display='none'"/)
            assert.ok(html.indexOf(ICONS.share) < html.indexOf(ICONS.comment))
            assert.ok(html.indexOf(ICONS.comment) < html.indexOf(ICONS.like))
        }
        assert.match(dynamic, /class="orig-author-avatar"[^>]*onerror="[^"]+noface.jpg/)
        assert.match(user, /--image-columns: 2/)
        assert.equal(calculateViewport('user', { data: { name: '长名字'.repeat(100) } }).width, 1000)
    })

    it('counts overflow on the ninth tile and collapses blank lines across rich text nodes', function () {
        const grid = renderMediaHtml(Array(12).fill('pic.jpg'))
        assert.equal(grid.match(/class="image-item"/g).length, 9)
        assert.match(grid.split('class="image-item"').at(-1), /class="image-more">\+3/)
        const html = parseRichText([{ text: '正文\n\n' }, { text: '\n\n' }, { type: 'RICH_TEXT_NODE_TYPE_AT', text: '@用户' }])
        assert.match(html, /^正文<br><br><span [^>]+>@用户<\/span>$/)
    })
})
