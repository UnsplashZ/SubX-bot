/**
 * 富文本解析器
 * 解析 Bilibili 富文本节点 (表情、@用户、话题、投票、URL等)
 */
const { loadRichTextIcon } = require('./richtextIcons')
const { isEmojiToken, splitEmojiTokens } = require('./biliEmojiRegistry')

const ICON_LINK_TYPES = new Set([
    'RICH_TEXT_NODE_TYPE_WEB',
    'RICH_TEXT_NODE_TYPE_VOTE',
    'RICH_TEXT_NODE_TYPE_LOTTERY',
    'RICH_TEXT_NODE_TYPE_BV'
])

const TEXT_LINK_TYPES = new Set([
    'RICH_TEXT_NODE_TYPE_AT',
    'RICH_TEXT_NODE_TYPE_GOODS',
    'RICH_TEXT_NODE_TYPE_URL'
])

const XHS_EMOJI = {
    '[笑哭R]': '😂', '[微笑R]': '🙂', '[赞R]': '👍', '[捂脸R]': '🤦',
    '[偷笑R]': '🤭', '[哭惹R]': '🥺', '[害羞R]': '☺️', '[派对R]': '🥳',
    '[哇R]': '🤩', '[暗中观察R]': '👀', '[石化R]': '🗿', '[生气R]': '😠',
    '[飞吻R]': '😘', '[色色R]': '😍', '[斜眼R]': '😒', '[失望R]': '😞',
    '[汗颜R]': '😓', '[鼓掌R]': '👏', '[大笑R]': '😆', '[开心R]': '😄',
    '[流泪R]': '😢', '[爱心R]': '❤️', '[doge]': '🐶'
}

function escapeHtml(text) {
    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;')
        .replace(/\r\n?|\n/g, '<br>')
}

function escapeAttr(text) {
    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
}

function normalizeJumpUrl(url) {
    const raw = String(url || '').trim()
    if (!raw) return ''
    if (raw.startsWith('//')) return `https:${raw}`
    return raw
}

function resolveLinkText(node) {
    const rawText = String(node?.text || '').trim()
    if (rawText) return rawText

    const jumpUrl = normalizeJumpUrl(node?.jump_url)
    if (jumpUrl) return jumpUrl

    const origText = String(node?.orig_text || '').trim()
    if (origText) return origText

    return rawText || '链接'
}

function isTopicDetailJumpUrl(url) {
    const jumpUrl = normalizeJumpUrl(url)
    if (!jumpUrl) return false
    return /\/v\/topic\/detail\/\?topic_id=\d+/.test(jumpUrl)
}

function renderTextLink(node, extraClassName = '') {
    const text = resolveLinkText(node)
    const title = normalizeJumpUrl(node?.jump_url) || ''
    const className = extraClassName
        ? `${extraClassName} rich-link rt-link-text`
        : 'rich-link rt-link-text'
    const titleAttr = title ? ` title="${escapeAttr(title)}"` : ''
    return `<span class="${className}"${titleAttr}>${escapeHtml(text)}</span>`
}

function renderIconLink(node, extraClassName = '') {
    const iconSvg = loadRichTextIcon(node?.type)
    const iconHtml = iconSvg
        ? `<span class="rt-link-icon">${iconSvg}</span>`
        : ''
    const className = extraClassName === 'topic-tag' ? 'rt-link-inline topic-link-inline' : 'rt-link-inline'
    return `<span class="${className}">${iconHtml}${renderTextLink(node, extraClassName)}</span>`
}

function renderEmojiImage(iconUrl, altText) {
    if (!iconUrl) return escapeHtml(altText)
    const safeAlt = escapeAttr(altText)
    return `<img class="emoji" src="${escapeAttr(iconUrl)}" alt="${safeAlt}" />`
}

function renderTextWithEmojiFallback(text, emojiContext = null, shortcodes = null) {
    const rawText = String(text || '')
    if (!rawText) return ''

    const parts = splitEmojiTokens(rawText)
    return parts.map(part => {
        if (!part) return ''
        if (isEmojiToken(part)) {
            const matched = emojiContext?.lookupEmojiByText?.(part)
            if (matched?.iconUrl) {
                return renderEmojiImage(matched.iconUrl, part)
            }
            if (shortcodes?.[part]) return shortcodes[part]
        }
        return escapeHtml(part)
    }).join('')
}

// 话题字符的终止符：空白、# 、HTML 特殊字符与常见中英文标点（话题内容不含这些字符）
const TOPIC_STOP_CHARS = new Set(['#', '<', '>', '"', "'", '&', '@',
    ' ', '\t', '\r', '\n', '\u00a0',
    '，', '。', '！', '？', '、', '；', '：', '（', '）', '【', '】', '《', '》',
    ',', '.', '!', '?', ';', ':', '(', ')', '[', ']', '{', '}', '/', '\\', '|'])

/**
 * 从 text[start]（必须为 '#'）扫描一个话题串：
 * - 抖音链式："#抽象#搞笑#精神状态#耀祖" → 多个话题
 * - 闭合单话题："#旅行#"（# 后紧跟终止符，即两个 # 之间无内容）
 * - 开式单话题："#穿搭"（后随空白或终止符）
 * 返回 { segments, closed, end }；end 为已消费的结束下标。
 */
function matchTopicRun(text, start) {
    const segments = []
    let i = start
    let closed = false

    while (i < text.length && text[i] === '#') {
        let j = i + 1
        while (j < text.length && !TOPIC_STOP_CHARS.has(text[j])) j++
        if (j === i + 1) {
            // 空片段：连续 ## 或 # 后紧跟终止符。已在话题串中间则结束扫描
            if (segments.length === 0) return null
            break
        }
        segments.push(text.slice(i + 1, j))
        i = j
        if (i < text.length && text[i] === '#') {
            // lookahead：# 之后还有话题内容 → 作为链式分隔符继续；否则视为闭合 # 
            if (i + 1 < text.length && !TOPIC_STOP_CHARS.has(text[i + 1])) continue
            closed = true
            i += 1
        }
        break
    }

    if (segments.length === 0) return null
    return { segments, closed, end: i }
}

function renderTopicRun(span, run, renderText) {
    // 链式话题：每个话题独立标签，空格分隔（原串无空格的写法渲染出来更易读）
    if (run.segments.length > 1) {
        return run.segments
            .map(seg => `<span class="topic-tag">#${renderText(seg)}</span>`)
            .join(' ')
    }
    // 闭合单话题：保留原样（含两个 #）
    if (run.closed) {
        return `<span class="topic-tag">${renderText(span.slice(run.start, run.end))}</span>`
    }
    // 开式单话题："#穿搭"
    return `<span class="topic-tag">#${renderText(run.segments[0])}</span>`
}

function renderTopicSpan(span, renderText) {
    let html = ''
    let cursor = 0
    let idx = span.indexOf('#')

    while (idx !== -1) {
        const run = matchTopicRun(span, idx)
        if (!run) {
            idx = span.indexOf('#', idx + 1)
            continue
        }
        run.start = idx
        html += renderText(span.slice(cursor, idx))
        html += renderTopicRun(span, run, renderText)
        cursor = run.end
        idx = span.indexOf('#', run.end)
    }

    return html + renderText(span.slice(cursor))
}

function renderPlainSpan(rawText, renderText) {
    // Match whole entities before scanning generic topics, keeping URL fragments and @ inside labels intact.
    const tokenPattern = /#([^#\n[\]]+?)\[([^\s#[\]]+)\]#|https?:\/\/[^\s<>"']+|@[^\s#@，。！？、；：:（）()[\]{}<>]+/gu
    let cursor = 0
    let html = ''

    for (const match of rawText.matchAll(tokenPattern)) {
        const [token, label, marker] = match
        html += renderTopicSpan(rawText.slice(cursor, match.index), renderText)
        if (marker) {
            const kind = marker.trim().toLowerCase()
            html += kind === '话题' || kind === 'topic'
                ? `<span class="topic-tag">#${renderText(label)}</span>`
                : `<span class="inline-anchor">${renderText(label)}</span>`
        } else if (token.startsWith('@')) {
            html += `<span class="at-user">${renderText(token)}</span>`
        } else {
            const url = token.replace(/[。，、！？；：:,.!?;]+$/u, '')
            html += `<span class="rich-link external-link" title="${escapeAttr(url)}">${escapeHtml(url)}</span>`
            html += renderText(token.slice(url.length))
        }
        cursor = match.index + token.length
    }

    return html + renderTopicSpan(rawText.slice(cursor), renderText)
}

function renderExternalRichText(text, emojiContext = null) {
    const renderText = part => renderTextWithEmojiFallback(part, emojiContext, XHS_EMOJI)
    return renderPlainSpan(String(text || ''), renderText)
}

function renderUnknownNodeText(text, emojiContext = null) {
    const html = renderTextWithEmojiFallback(text, emojiContext)
    if (!html) return ''
    return `<span class="rt-link-text">${html}</span>`
}

/**
 * 解析富文本节点数组，返回 HTML 字符串
 * @param {Array} nodes - 富文本节点数组
 * @param {String} rawText - 原始文本 (fallback)
 * @param {Object|null} emojiContext - 当前卡片表情渲染上下文
 * @returns {String} HTML 字符串
 */
function parseRichText(nodes, rawText, emojiContext = null) {
    let html
    if (nodes && nodes.length > 0) {
        html = nodes.map(node => {
            const type = node?.type
            const text = node?.text

            if (type === 'RICH_TEXT_NODE_TYPE_TEXT' || !type) {
                return renderTextWithEmojiFallback(text, emojiContext)
            }

            if (type === 'RICH_TEXT_NODE_TYPE_EMOJI') {
                const registered = emojiContext?.registerEmojiNode?.(node) || null
                const icon = node?.emoji?.icon_url
                    || registered?.iconUrl
                    || emojiContext?.lookupEmojiByText?.(text)?.iconUrl
                    || ''
                return renderEmojiImage(icon, text)
            }

            if (type === 'RICH_TEXT_NODE_TYPE_TOPIC') {
                if (isTopicDetailJumpUrl(node?.jump_url)) {
                    return renderIconLink(node, 'topic-tag')
                }
                return renderTextLink(node, 'topic-tag')
            }

            if (ICON_LINK_TYPES.has(type)) {
                const extraClassName = type === 'RICH_TEXT_NODE_TYPE_VOTE'
                    ? 'vote-inline'
                    : ''
                return renderIconLink(node, extraClassName)
            }

            if (TEXT_LINK_TYPES.has(type)) {
                if (type === 'RICH_TEXT_NODE_TYPE_AT') return renderTextLink(node, 'at-user')
                if (type === 'RICH_TEXT_NODE_TYPE_TOPIC') return renderTextLink(node, 'topic-tag')
                return renderTextLink(node)
            }

            return renderUnknownNodeText(text, emojiContext)
        }).join('')
    } else {
        html = renderTextWithEmojiFallback(rawText, emojiContext)
    }
    return html.replace(/(?:<br>){3,}/g, '<br><br>')
}

module.exports = {
    parseRichText,
    renderExternalRichText
}
