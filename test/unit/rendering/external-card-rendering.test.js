#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const { renderLegacyPreviewBody } = require('../../../src/services/imageGenerator/generators/previewCard')
const { generateCSS, getTypeConfig } = require('../../../src/services/imageGenerator/core/theme')
const {
    renderDouyinVideoContent,
    renderDouyinNoteContent,
    renderDouyinLivePhotoContent
} = require('../../../src/services/imageGenerator/renderers/douyin')
const { renderXhsVideoContent, renderXhsNoteContent } = require('../../../src/services/imageGenerator/renderers/xiaohongshu')
const ICONS = require('../../../src/services/imageGenerator/renderers/icons')

const typeBadgeHtml = '<span class="type-badge">测试类型</span>'
const author = { name: '作者', face: '' }

function assertCardHeader(html) {
    assert.ok(html.includes('class="avatar-wrapper avatar-wrapper--no-frame"'))
    assert.match(html, /<img class="avatar no-frame"[^>]*onerror="this.style.display='none'"/)
    assert.ok(!html.includes('cover-badge'))
    assert.doesNotMatch(html, /type-badge|card-badge-bar|测试类型/)
}

describe('external card top strips', function () {
    for (const [type, label, icon, key, platform] of [
        ['douyin_video', '视频', ICONS.video, 'douyin', '抖音'],
        ['douyin_note', '图集', ICONS.collection, 'douyin', '抖音'],
        ['douyin_live_photo', 'Live Photo', ICONS.livePhoto, 'douyin', '抖音'],
        ['xhs_video', '视频', ICONS.video, 'xiaohongshu', '小红书'],
        ['xhs_note', '图文笔记', ICONS.note, 'xiaohongshu', '小红书']
    ]) {
        it(`shows the platform once on the right for ${type}`, function () {
            const payload = { type, data: { author } }
            const current = getTypeConfig(type, payload)
            assert.deepEqual(current.platform, { key, label: platform, icon: ICONS[key] })
            const html = renderLegacyPreviewBody(type, payload, null, true, current)
            assert.match(html, /^<div class="card">\s*<div class="type-badge card-top-strip">/)
            assert.equal(html.split(platform).length - 1, 1)
            assert.ok(html.includes(`<span class="badge-icon">${icon}</span>`))
            assert.ok(html.includes(`<span class="badge-label">${label}</span>`))
            assert.ok(html.includes(`<span class="platform-icon">${ICONS[key]}</span>`))
            assert.ok(html.includes(`<span class="platform-label">${platform}</span>`))
            assert.doesNotMatch(html, /card-badge-bar|type-badge--/)
        })
    }
})

for (const [render, durationKey] of [
    [renderDouyinVideoContent, 'duration'],
    [renderXhsVideoContent, 'video_duration']
]) {
    describe(render.name, function () {
        it('layers the backdrop, cover, scrim and duration inside the cover', function () {
            const data = { author, cover: 'cover.jpg?a=1&b=2', [durationKey]: 65, pubdate: 1710000000 }
            const html = render({ data }, null, { typeBadgeHtml })
            assertCardHeader(html)
            const cover = html.split('<div class="content"')[0]
            assert.ok(cover.includes('<div class="cover-container external" data-layout-key="cover">'))
            assert.ok(cover.includes(`<img class="cover-backdrop" src="cover.jpg?a=1&amp;b=2" aria-hidden="true" onerror="this.style.display='none'" />`))
            assert.ok(cover.includes('<img class="cover video" src="cover.jpg?a=1&amp;b=2" />'))
            assert.ok(cover.includes('<div class="cover-scrim"></div>'))
            assert.match(cover, /<div class="cover-bottom-right">\s*<span class="cover-meta-chip">1:05<\/span>\s*<\/div>/)
            assert.doesNotMatch(html, /时长[:：]/)
            assert.equal(html.split('1:05').length - 1, 1)
        })

        it('omits the duration when absent or nonpositive', function () {
            for (const duration of [undefined, 0, -1]) {
                const html = render({ data: { [durationKey]: duration } }, null, null)
                assert.doesNotMatch(html, /cover-bottom-right|cover-meta-chip|type-badge/)
            }
        })
    })
}

for (const render of [renderDouyinNoteContent, renderDouyinLivePhotoContent, renderXhsNoteContent]) {
    const live = render === renderDouyinLivePhotoContent
    describe(render.name, function () {
        it('omits empty grids and badge bars', function () {
            const html = render({ data: { author } })
            assert.doesNotMatch(html, /note-image-grid|note-thumb-item|card-badge-bar/)
        })

        for (const [count, columns] of [[1, 1], [2, 2], [3, 3], [4, 2], [7, 2]]) {
            it(`uses cols-${columns} for a set of ${count}`, function () {
                const images = Array.from({ length: count }, (_, i) => `image-${i}.jpg`)
                const media = live ? { livePhotos: images.map(cover => ({ cover })) } : { images }
                const html = render({ data: { author, ...media } }, null, { typeBadgeHtml })
                assertCardHeader(html)
                assert.ok(html.includes(`<div class="note-image-grid cols-${columns}">`))

                const tiles = html.split('<div class="note-thumb-item">').slice(1)
                assert.equal(tiles.length, Math.min(count, 4))
                for (const [index, tile] of tiles.entries()) {
                    const contents = tile.split('</div>')[0]
                    assert.ok(contents.includes(`<img class="note-thumb${live ? ' live-photo' : ''}" src="${images[index]}" />`))
                    if (live) {
                        assert.ok(contents.includes(`<span class="live-photo-badge">${ICONS.livePhoto}<span>LIVE</span></span>`))
                    } else {
                        assert.ok(!contents.includes('live-photo-badge'))
                    }
                    if (count > 4 && index === 3) {
                        assert.ok(contents.trim().endsWith(`<div class="note-more">+${count - 4}`))
                    }
                }
                assert.equal(html.split('class="note-more"').length - 1, count > 4 ? 1 : 0)
            })
        }
    })
}

describe('Xiaohongshu description', function () {
    it('normalizes whitespace-only lines in titles and descriptions while preserving paragraphs', function () {
        const title = '北京  汤泉 \t\r\n\t\r\n  \r\n#周末[话题]#'
        const desc = '#图1[image_anchor]#是分布地图  \n\t\n正文\n \n\t\n\n尾段[笑哭R][笑哭R]'
        const html = renderXhsNoteContent({ data: { title, desc } })
        assert.ok(html.includes('北京  汤泉<br><br><span class="topic-tag">#周末</span>'))
        assert.ok(html.includes('<span class="inline-anchor">图1</span>是分布地图<br><br>正文<br><br>尾段😂😂'))
    })

    it('preserves topics and emoji across the previous 200-character cutoff', function () {
        for (const length of [196, 199]) {
            const prefix = '文'.repeat(length)
            const desc = prefix + '🌸#春日旅行#\n\n\n\n尾段'
            const html = renderXhsNoteContent({ data: { desc } })
            const text = `${prefix}🌸<span class="topic-tag">#春日旅行#</span><br><br>尾段`
            assert.ok(html.includes(`<div class="text-content xhs-desc">${text}</div>`))
        }
    })
})

describe('inline topic and overflow styles', function () {
    const css = generateCSS({}, { width: 1000 }).replace(/\s+/g, ' ')

    function rule(selector) {
        const start = css.indexOf(`${selector} {`)
        assert.notEqual(start, -1, selector)
        return css.slice(start, css.indexOf('}', start))
    }

    it('uses theme-specific inline topic colors and a smaller title size', function () {
        assert.ok(rule(':root').includes('--color-topic: #3E5E7E;'))
        assert.ok(rule('.theme-dark').includes('--color-topic: #91B2D4;'))
        const topic = rule('.topic-tag, .topic-tag.rt-link-text')
        for (const style of ['display: inline;', 'background: none;', 'border-radius: 0;', 'padding: 0;',
            'margin: 0 3px 0 0;', 'font-size: 1em;', 'font-weight: 500;', 'color: var(--color-topic);']) {
            assert.ok(topic.includes(style), style)
        }
        assert.ok(rule('.title .topic-tag').includes('font-size: 0.76em; font-weight: 500; letter-spacing: 0;'))
        assert.ok(rule('.rt-link-inline.topic-link-inline').includes('color: var(--color-topic); font-weight: 500;'))
        assert.ok(rule('.inline-anchor').includes('font-weight: 600; color: var(--color-text); margin-right: 2px;'))
    })

    it('shows eight note lines and limits the overflow fade to the last 1.6em', function () {
        assert.ok(rule('.xhs-desc').includes('max-height: calc(22px * 1.68 * 8);'))
        const mask = rule('.text-content.truncated, .orig-text.truncated, .article-excerpt.truncated, .article-body.truncated, .bangumi-desc.truncated')
        const gradient = 'linear-gradient(to bottom, #000 0%, #000 calc(100% - 1.6em), transparent 100%)'
        assert.ok(mask.includes(` -webkit-mask-image: ${gradient};`))
        assert.ok(mask.includes(` mask-image: ${gradient};`))
    })
})
