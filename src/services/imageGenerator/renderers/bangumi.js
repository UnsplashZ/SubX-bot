const { escapeHtml, formatNumber } = require('../core/formatters')
const ICONS = require('./icons')
const { parseRichText } = require('./components/richtext')
const { resolvePlainTextContent } = require('./components/contentNodes')

function renderStatus(info) {
    const publish = info.publish || {}
    const finished = publish.is_finish === 1
    const styles = (info.styles || []).map(style => style.name || style)
    const areas = (info.areas || []).map(area => area.name || area).join('/')
    const isMovie = info.season_type === 2 || styles.includes('电影') || /电影/.test(info.type_desc)
    const standalone = [2, 3].includes(info.season_type) || /电影|纪录/.test(info.type_desc) ||
        styles.includes('电影') || styles.includes('纪录片')
    const metadata = []
    const tags = []
    if (publish.release_date_show) metadata.push(`${publish.release_date_show}${isMovie ? '上映' : '开播'}`)
    if (!standalone) {
        if (finished) {
            const epDesc = info.new_ep?.desc
                ?.replace(/^已完结[\s,，·]*/u, '')
                .replace(/[,，]\s*/g, ' · ')
                .trim()
            metadata.push(epDesc)
        } else {
            const episode = info.new_ep?.title || info.new_ep?.index_show
            const episodeNumber = parseInt(episode, 10)
            metadata.push(Number.isFinite(episodeNumber) ? `更新至第${episodeNumber}集` : episode)
            const time = publish.pub_time?.match(/[ T](\d\d:\d\d)/)
            if (time) {
                const day = new Date(publish.pub_time.replace(' ', 'T')).getDay()
                if (Number.isFinite(day)) metadata.push(`每周${'日一二三四五六'[day]} ${time[1]}更新`)
            }
        }
        if (publish.is_finish != null) {
            tags.push(`<span class="season-state">${finished ? '已完结' : '连载中'}</span>`)
        }
    }
    metadata.push(areas)
    tags.push(...styles.map(style => `<span>${escapeHtml(style)}</span>`))
    return `<div class="status-line" data-layout-key="statusLine">
        <div class="season-meta">${escapeHtml(metadata.filter(Boolean).join(' · '))}</div>
        <div class="season-tags">${tags.join('')}</div>
    </div>`
}

function renderBangumiContent(data, emojiContext = null) {
    const info = data.data
    const title = resolvePlainTextContent(info.title)
    const desc = resolvePlainTextContent(info.desc)
    const score = Number(info.rating?.score)
    const rating = Number.isFinite(score) && score > 0
        ? `<span class="season-rating">${ICONS.starFill} ${score}<small>分</small></span>`
        : ''
    const followLabel = [2, 3, 5, 7].includes(info.season_type) ? '追剧人数' : '追番人数'
    const stats = [
        ['总播放', info.stat?.views],
        [followLabel, info.stat?.follow],
        ['总弹幕', info.stat?.danmakus]
    ]
    return `
        <div class="season-layout">
            <div class="cover-container season-poster" data-layout-key="cover">
                <img class="cover bangumi" src="${escapeHtml(info.cover)}" />
            </div>
            <div class="content season-info" data-layout-key="content">
                <div class="season-heading">
                    <div class="title" data-layout-key="title">${parseRichText(title.richTextNodes, title.text, emojiContext)}</div>
                    ${rating}
                </div>
                ${renderStatus(info)}
                <div class="stats season-stats" data-layout-key="stats">
                    ${stats.map(([label, value]) => `<div><strong>${escapeHtml(formatNumber(value))}</strong>${label}</div>`).join('')}
                </div>
                <div class="bangumi-desc" data-layout-key="text">${parseRichText(desc.richTextNodes, desc.text, emojiContext)}</div>
            </div>
        </div>
    `
}

module.exports = { renderBangumiContent }
