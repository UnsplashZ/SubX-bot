#!/usr/bin/env node
'use strict'

const assert = require('assert')
const { buildMockPreviewTarget } = require('../../tools/preview-lab/mockData')
const { getDefaultTemplate } = require('../../../src/services/previewTemplate/defaults')
const { generatePreviewCard, generatePreviewCardArtifacts, finalizePreviewLayout } = require('../../../src/services/imageGenerator/generators/previewCard')
const browserManager = require('../../../src/services/imageGenerator/core/browser')
const { generateCSS, calculateViewport } = require('../../../src/services/imageGenerator/core/theme')
const imageGenerator = require('../../../src/services/imageGenerator')
const config = require('../../../src/config')

async function assertTopStripLayout(html, type) {
    const page = await browserManager.createPage(calculateViewport())
    try {
        await page.setContent(html)
        await page.evaluate(finalizePreviewLayout)
        const layout = await page.evaluate(() => {
            const card = document.querySelector('.card')
            const strip = card.querySelector(':scope > .card-top-strip:first-child')
            const rect = selector => card.querySelector(selector).getBoundingClientRect()
            const centerY = selector => {
                const box = rect(selector)
                return box.top + box.height / 2
            }
            const body = rect('.season-poster, .content > .header')
            const rightEdge = rect('.season-info, .content > .header').right
            const cover = card.querySelector(':scope > .cover-container')
            const platformIcon = strip.querySelector('.platform-icon')
            return {
                card: card.getBoundingClientRect().toJSON(),
                strip: strip.getBoundingClientRect().toJSON(),
                left: rect('.badge-icon').left,
                right: rect('.platform-label').right,
                contentLeft: body.left,
                contentRight: rightEdge,
                coverTop: cover?.getBoundingClientRect().top,
                leftDelta: centerY('.badge-icon') - centerY('.badge-label'),
                rightDelta: centerY('.platform-icon') - centerY('.platform-label'),
                platformColor: getComputedStyle(platformIcon).color,
                labelColor: getComputedStyle(strip.querySelector('.platform-label')).color,
                neutralColor: getComputedStyle(strip.querySelector('.badge-icon')).color
            }
        })
        const { card, strip } = layout
        assert.strictEqual(strip.x, card.x + 1, type)
        assert.strictEqual(strip.y, card.y + 1, type)
        assert.strictEqual(strip.width, card.width - 2, type)
        assert.strictEqual(layout.left, strip.left + 30, type)
        assert.strictEqual(layout.right, strip.right - 30, type)
        assert.ok(Math.abs(layout.left - layout.contentLeft) <= 1, `${type} left edge`)
        assert.ok(Math.abs(layout.right - layout.contentRight) <= 1, `${type} right edge`)
        assert.ok(Math.abs(layout.leftDelta) <= 1, `${type} type alignment: ${layout.leftDelta}px`)
        assert.ok(Math.abs(layout.rightDelta) <= 1, `${type} platform alignment: ${layout.rightDelta}px`)
        assert.strictEqual(layout.platformColor, layout.neutralColor, type)
        assert.strictEqual(layout.labelColor, layout.neutralColor, type)
        if (['video', 'live', 'douyin_video', 'xhs_video'].includes(type)) {
            assert.strictEqual(layout.coverTop, strip.bottom, type)
        }
    } finally {
        await browserManager.closePage(page)
    }
}

describe('preview template rendering', function () {
    this.timeout(60000)
    const originalPreviewLayoutConfig = config.previewLayoutConfig

    after(async function () {
        config.__getMutableCompatStateForTests().previewLayoutConfig = originalPreviewLayoutConfig
        await imageGenerator.cleanup()
    })

    it('renders all editable default templates through Puppeteer and returns node metadata', async function () {
        const types = ['video', 'dynamic', 'article', 'live', 'bangumi', 'user']

        for (const type of types) {
            const target = buildMockPreviewTarget(type, {
                mediaMode: 'grid',
                isForward: true,
                withCommonCard: true,
                withEmbeddedResource: true,
                withOpusLinkCard: true,
                withVote: true
            })
            if (type === 'bangumi') target.info.data.desc = '长简介'.repeat(500)
            const artifacts = await generatePreviewCardArtifacts(target.info, type, null, true, {
                draftTemplate: getDefaultTemplate(type),
                collectElementMetadata: true
            })

            assert.ok(artifacts.base64.length > 1000, `${type} should render a png`)
            assert.strictEqual(artifacts.debugMeta.renderer, 'preview-template-v2')
            assert.ok(artifacts.html.includes('data-template-node-id="root"'), `${type} should expose template ids`)
            assert.ok(artifacts.html.includes('data-layout-key='), `${type} should keep layout keys`)
            const { container, elements } = artifacts.elementMetadata
            assert.strictEqual(container.width, 1000)
            assert.ok(elements.root?.box, `${type} should return root metadata`)
            assert.ok(elements.typeBadge?.visible, `${type} should expose the type badge`)
            await assertTopStripLayout(artifacts.html, type)
            if (type === 'bangumi') {
                const poster = elements.cover.box
                const content = elements.content.box
                assert.strictEqual(poster.width, 360)
                assert.strictEqual(poster.height, 480)
                assert.strictEqual(content.height, poster.height)
                assert.strictEqual(content.x, poster.x + poster.width + 28)
                assert.strictEqual(elements.text.box.y + elements.text.box.height, poster.y + poster.height)
            }
        }
    })

    it('keeps long author names inside the card and honors template badge offsets', async function () {
        const target = buildMockPreviewTarget('video')
        target.info.data.owner.name = '超长用户名'.repeat(60)
        const draftTemplate = getDefaultTemplate('video')
        draftTemplate.nodesById.typeBadge.layout.transform = { x: 10, y: 8 }
        const { elementMetadata } = await generatePreviewCardArtifacts(target.info, 'video', null, true, {
            draftTemplate,
            collectElementMetadata: true
        })
        const { container, elements } = elementMetadata
        assert.strictEqual(container.width, 1000)
        assert.strictEqual(elements.typeBadge.box.x, elements.card.box.x + 1 + 10)
        assert.strictEqual(elements.typeBadge.box.y, elements.card.box.y + 1 + 8)
        assert.strictEqual(elements.avatar.box.width, 60)
        assert.strictEqual(elements.avatar.box.x, elements.title.box.x)
        assert.strictEqual(elements.title.box.x, elements.stats.box.x)
        assert.ok(Math.abs(elements.cover.box.height - elements.cover.box.width * 9 / 16) < 1)
        const author = elements.authorName.box
        assert.ok(author.x + author.width <= elements.header.box.x + elements.header.box.width)
    })

    it('collapses the strip for group and template visibility switches', async function () {
        const state = config.__getMutableCompatStateForTests()
        const original = state.groupConfigs
        const target = buildMockPreviewTarget('video')
        state.groupConfigs = { 101: { labelConfig: { video: false } } }
        try {
            for (const groupId of ['101', null]) {
                const draftTemplate = getDefaultTemplate('video')
                if (!groupId) draftTemplate.nodesById.typeBadge.visible = false
                const { elementMetadata } = await generatePreviewCardArtifacts(target.info, 'video', groupId, true, {
                    draftTemplate,
                    collectElementMetadata: true
                })
                const { card, typeBadge, cover } = elementMetadata.elements
                if (groupId) assert.strictEqual(typeBadge, undefined)
                else assert.strictEqual(typeBadge.visible, false)
                assert.strictEqual(cover.box.y, card.box.y + 1)
            }
        } finally {
            state.groupConfigs = original
        }
    })

    it('keeps custom card nodes below the strip', async function () {
        const draftTemplate = getDefaultTemplate('video')
        draftTemplate.nodesById.intro = {
            id: 'intro', type: 'text', parentId: 'card', layout: { mode: 'flow' },
            binding: { source: 'static', value: '简介', format: 'plainText' }
        }
        draftTemplate.childrenByParentId.card.unshift('intro')
        const { elementMetadata } = await generatePreviewCardArtifacts(buildMockPreviewTarget('video').info, 'video', null, true, {
            draftTemplate,
            collectElementMetadata: true
        })
        const { card, typeBadge, intro } = elementMetadata.elements
        assert.strictEqual(typeBadge.box.y, card.box.y + 1)
        assert.strictEqual(intro.box.y, typeBadge.box.y + typeBadge.box.height)
    })

    it('aligns external type and platform icons for Chinese and Latin labels', async function () {
        const image = buildMockPreviewTarget('video').info.data.pic
        for (const type of ['douyin_video', 'douyin_note', 'douyin_live_photo', 'xhs_video', 'xhs_note']) {
            const data = { cover: image, author: { face: image }, images: [image], livePhotos: [{ cover: image }] }
            const { html } = await generatePreviewCardArtifacts({ type, data }, type, null)
            await assertTopStripLayout(html, type)
        }
    })

    it('keeps continuous corners concentric and avatars, pills and status dots round', async function () {
        const page = await browserManager.createPage(calculateViewport())
        try {
            const style = generateCSS({ gradientMix: 'none' }, calculateViewport())
            await page.setContent(`${style}<div class="container gradient-bg"><div class="card">
                <div class="note-thumb-item"><span class="note-more">+3</span></div>
                <img class="avatar"><span class="live-badge-status">直播中</span>
            </div></div>`)
            const corners = await page.evaluate(() => {
                function corner(selector, pseudo) {
                    const css = getComputedStyle(document.querySelector(selector), pseudo)
                    return [css.borderRadius, css.cornerShape]
                }
                return {
                    padding: getComputedStyle(document.querySelector('.container')).padding,
                    container: corner('.container'),
                    before: corner('.container', '::before'),
                    after: corner('.container', '::after'),
                    card: corner('.card'),
                    tile: corner('.note-thumb-item'),
                    more: corner('.note-more'),
                    avatar: corner('.avatar'),
                    pill: corner('.live-badge-status'),
                    dot: corner('.live-badge-status', '::before')
                }
            })
            const continuous = 'superellipse(1.6)'
            assert.strictEqual(corners.padding, '20px')
            assert.ok(Math.abs(parseFloat(corners.container[0]) - (36 + 20 * 1.433)) < 0.1, `container radius: ${corners.container[0]}`)
            assert.strictEqual(corners.container[1], continuous)
            assert.deepStrictEqual(corners.before, corners.container)
            assert.deepStrictEqual(corners.after, corners.container)
            assert.deepStrictEqual(corners.card, ['36px', continuous])
            assert.deepStrictEqual(corners.tile, ['24px', continuous])
            assert.ok(Math.abs(parseFloat(corners.more[0]) - (24 - 10 * 1.433)) < 0.1, `more radius: ${corners.more[0]}`)
            assert.strictEqual(corners.more[1], continuous)
            for (const [key, radius] of [['avatar', '50%'], ['pill', '999px'], ['dot', '50%']]) {
                assert.strictEqual(corners[key][0], radius, key)
                assert.ok(['round', 'superellipse(1)'].includes(corners[key][1]), key)
            }
        } finally {
            await browserManager.closePage(page)
        }
    })

    it('uses a bounded portrait backdrop and masks only overflowing text after layout', async function () {
        const page = await browserManager.createPage(calculateViewport())
        try {
            const style = generateCSS({ gradientMix: 'none' }, calculateViewport())
            const eightLines = Array(8).fill('<span class="inline-anchor">图1</span>正文 <span class="topic-tag">#话题</span>').join('<br>')
            for (const [width, height] of [[90, 160], [160, 90]]) {
                const source = `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'/>`
                await page.setContent(`${style}<div class="cover-container external">
                    <img class="cover-backdrop" src="${source}">
                    <img class="cover video" src="${source}">
                </div>
                <div class="text-content article-excerpt">${'摘要'.repeat(500)}</div>
                <div class="text-content xhs-desc" style="max-height: 295px">${eightLines}</div>
                <div class="text-content xhs-desc">${eightLines}<br>第九行</div>
                <div class="text-content video-desc">短简介</div>`)
                await page.evaluate(finalizePreviewLayout)
                const result = await page.evaluate(() => {
                    const cover = document.querySelector('.cover-container')
                    const image = cover.querySelector('.cover')
                    return {
                        portrait: cover.classList.contains('cover-container--portrait'),
                        height: cover.offsetHeight,
                        ratio: image.offsetWidth / image.offsetHeight,
                        backdrop: getComputedStyle(cover.querySelector('.cover-backdrop')).display,
                        masked: [...document.querySelectorAll('.text-content')].map(el => getComputedStyle(el).maskImage)
                    }
                })
                assert.strictEqual(result.portrait, height > width)
                assert.strictEqual(result.height, height > width ? 750 : 563)
                assert.ok(Math.abs(result.ratio - width / height) < 0.01)
                assert.strictEqual(result.backdrop, height > width ? 'block' : 'none')
                assert.match(result.masked[0], /linear-gradient/)
                assert.strictEqual(result.masked[1], 'none')
                assert.match(result.masked[2], /linear-gradient/)
                assert.strictEqual(result.masked[3], 'none')
            }
        } finally {
            await browserManager.closePage(page)
        }
    })

    it('generates editable cards through the v2 template path even with legacy config', async function () {
        config.__getMutableCompatStateForTests().previewLayoutConfig = {
            version: 1,
            global: {
                video: {
                    elements: {
                        cover: { layout: { offsetX: 12 } }
                    }
                }
            }
        }
        const target = buildMockPreviewTarget('video')
        const base64 = await generatePreviewCard(target.info, 'video', null, true)
        assert.ok(base64.length > 1000)
    })
})
