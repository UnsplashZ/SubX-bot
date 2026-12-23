'use strict'

// 外部平台域名（抖音 / 小红书），用于 https 前缀补全与结构化解析门控
const EXTERNAL_DOMAINS = [
    'douyin.com', 'iesdouyin.com', 'xhslink.com', 'xhslink.cn', 'xiaohongshu.com'
]

const BILIBILI_DOMAINS = ['bilibili.com', 'b23.tv', 'bili2233.cn']
const KNOWN_DOMAINS = [...BILIBILI_DOMAINS, ...EXTERNAL_DOMAINS]

const BILIBILI_ROUTE_ROOTS = new Set([
    'video', 's', 'bangumi', 'play', 'opus', 'read', 'audio',
    'medialist', 'cheese', 'space', 'list', 'v', 'h5',
    'dynamic', 'topic-detail', 'festival'
])

const URL_SPAN_PATTERN = new RegExp(
    [
        'https?:\\/\\/[^\\s<>"\'`\\x00-\\x20\\x7f-\\uffff]+',
        '(?<![A-Za-z0-9._/@:-])(?:\\/\\/)?(?:[a-z0-9-]+\\.)*(?:bilibili\\.com|b23\\.tv|bili2233\\.cn|douyin\\.com|iesdouyin\\.com|xiaohongshu\\.com|xhslink\\.(?:com|cn))(?=[/?#])[^\\s<>"\'`\\x00-\\x20\\x7f-\\uffff]*'
    ].join('|'),
    'gi'
)

const SCHEMELESS_KNOWN_HOST_PATTERN = /^(?:\/\/)?(?:[a-z0-9-]+\.)*(?:bilibili\.com|b23\.tv|bili2233\.cn|douyin\.com|iesdouyin\.com|xiaohongshu\.com|xhslink\.(?:com|cn))(?=[/?#]|$)/i

function trimUnbalancedTrailingClosers(value) {
    let text = value
    const pairs = [['(', ')'], ['[', ']'], ['{', '}']]
    let changed = true
    while (changed && text.length > 0) {
        changed = false
        for (const [open, close] of pairs) {
            if (!text.endsWith(close)) {
                continue
            }
            let openCount = 0
            let closeCount = 0
            for (let i = 0; i < text.length; i += 1) {
                if (text[i] === open) openCount += 1
                else if (text[i] === close) closeCount += 1
            }
            if (closeCount > openCount) {
                text = text.slice(0, -1)
                changed = true
            }
        }
    }
    return text
}

function normalizeUrlToken(token) {
    const rawToken = String(token || '').trim()
    const markdownMatch = rawToken.match(/^\[[\s\S]*?\]\(\s*(<[^>]+>|[^\s)]+)\s*\)$/)
    const urlToken = markdownMatch ? markdownMatch[1].replace(/^<|>$/g, '') : rawToken
    const queryStart = urlToken.indexOf('?')
    const normalizedQuery = queryStart >= 0
        ? `${urlToken.slice(0, queryStart)}${urlToken.slice(queryStart).replace(/\\&/g, '&').replace(/&amp;/gi, '&')}`
        : urlToken

    let trimmed = normalizedQuery
        .trim()
        .replace(/^[("'“‘（【《「『<`]+/g, '')
        .replace(/["'”’）】》」』>`。,，！!？?；;:：.]+$/g, '')
    trimmed = trimUnbalancedTrailingClosers(trimmed)
    trimmed = trimmed.replace(/["'”’）】》」』>`。,，！!？?；;:：.]+$/g, '')
    return trimmed
}

function extractUrlSpans(message) {
    const text = String(message || '')
    const urlTokens = []
    const plainText = text.replace(URL_SPAN_PATTERN, (match) => {
        const normalized = normalizeUrlToken(match)
        if (normalized) {
            urlTokens.push(normalized)
        }
        return ' '
    })
    return { urlTokens, plainText }
}

function isUrlLikeToken(normalizedToken) {
    return /^https?:\/\//i.test(normalizedToken) || SCHEMELESS_KNOWN_HOST_PATTERN.test(normalizedToken)
}

function buildTokenInfo(token) {
    const rawToken = String(token || '').trim()
    const normalizedToken = normalizeUrlToken(rawToken)
    if (!normalizedToken) {
        return null
    }

    const hasScheme = /^https?:\/\//i.test(normalizedToken)
    const isSchemelessKnownUrl = !hasScheme && SCHEMELESS_KNOWN_HOST_PATTERN.test(normalizedToken)
    const urlCandidate = isSchemelessKnownUrl
        ? `https://${normalizedToken.replace(/^\/+/, '')}`
        : normalizedToken

    return {
        rawToken,
        normalizedToken,
        urlCandidate,
        isUrl: hasScheme || isSchemelessKnownUrl
    }
}

function createLink(type, id, groupId, match, meta = {}, sourceToken = '') {
    const normalizedSourceToken = normalizeUrlToken(sourceToken || match)
    const uniqueId = meta.uniqueId || id || normalizedSourceToken || type
    const cacheKey = groupId ? `${type}|${uniqueId}|${groupId}` : `${type}|${uniqueId}`
    return {
        type,
        id,
        cacheKey,
        match,
        meta,
        sourceToken: normalizedSourceToken
    }
}

function matchesDomain(host, domain) {
    return host === domain || host.endsWith(`.${domain}`)
}

function isPositiveInt(value) {
    return typeof value === 'string' && /^[1-9]\d*$/.test(value)
}

function parsePrefixedPositiveInt(segment, prefix) {
    if (typeof segment !== 'string') {
        return null
    }
    if (!segment.toLowerCase().startsWith(prefix)) {
        return null
    }
    const id = segment.slice(prefix.length)
    return isPositiveInt(id) ? id : null
}

function parseVideoId(segment) {
    if (typeof segment !== 'string' || !segment) {
        return null
    }
    if (/^BV[0-9A-Za-z]{10}$/.test(segment)) {
        return segment
    }
    const aid = parsePrefixedPositiveInt(segment, 'av')
    if (aid) {
        return `av${aid}`
    }
    return null
}

function stripBilibiliLocalePrefix(segments) {
    if (
        segments.length >= 2
        && /^[a-z]{2}(?:-[A-Za-z0-9]{2,8})?$/.test(segments[0])
        && BILIBILI_ROUTE_ROOTS.has(segments[1].toLowerCase())
    ) {
        return segments.slice(1)
    }
    return segments
}

function parseSpaceRoute(uid, resourceSegments, parsed, tokenInfo, groupId) {
    const { normalizedToken, urlCandidate } = tokenInfo
    if (resourceSegments.length === 0) {
        return createLink('user', uid, groupId, normalizedToken, {}, normalizedToken)
    }

    const section = (resourceSegments[0] || '').toLowerCase()

    if (section === 'dynamic') {
        return createLink('user', uid, groupId, normalizedToken, {}, normalizedToken)
    }

    if (section === 'favlist') {
        const fid = parsed.searchParams.get('fid')
        const ctype = parsed.searchParams.get('ctype')
        if (isPositiveInt(fid)) {
            if (ctype === '21') {
                return createLink('channel_series', fid, groupId, normalizedToken, {
                    url: urlCandidate,
                    uid,
                    seriesId: fid,
                    seriesType: 'season',
                    uniqueId: `season:${uid}:${fid}`
                }, normalizedToken)
            }
            return createLink('favorite_list', fid, groupId, normalizedToken, {
                url: urlCandidate,
                mediaId: fid,
                favoriteType: 'video',
                uniqueId: `video:${fid}`
            }, normalizedToken)
        }
        return null
    }

    const subSection = (resourceSegments[1] || '').toLowerCase()
    if (
        section === 'channel'
        && isPositiveInt(parsed.searchParams.get('sid'))
        && (subSection === 'collectiondetail' || subSection === 'seriesdetail')
    ) {
        const seriesId = parsed.searchParams.get('sid')
        const seriesType = subSection === 'collectiondetail' ? 'season' : 'series'
        return createLink('channel_series', seriesId, groupId, normalizedToken, {
            url: urlCandidate,
            uid,
            seriesId,
            seriesType,
            uniqueId: `${seriesType}:${uid}:${seriesId}`
        }, normalizedToken)
    }

    return null
}

function parseBilibiliUrl(parsed, host, segments, tokenInfo, groupId) {
    const { normalizedToken, urlCandidate } = tokenInfo

    if (host === 'space.bilibili.com') {
        if (isPositiveInt(segments[0])) {
            return parseSpaceRoute(segments[0], segments.slice(1), parsed, tokenInfo, groupId)
        }
        return null
    }

    if (host === 'live.bilibili.com') {
        if (isPositiveInt(segments[0])) {
            return createLink('live', segments[0], groupId, normalizedToken, {}, normalizedToken)
        }
        const prefix = (segments[0] || '').toLowerCase()
        if ((prefix === 'blanc' || prefix === 'h5') && isPositiveInt(segments[1])) {
            return createLink('live', segments[1], groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (host === 't.bilibili.com') {
        if (isPositiveInt(segments[0])) {
            return createLink('dynamic', segments[0], groupId, normalizedToken, {}, normalizedToken)
        }
        if (
            (segments[0] || '').toLowerCase() === 'h5'
            && (segments[1] || '').toLowerCase() === 'dynamic'
            && (segments[2] || '').toLowerCase() === 'detail'
            && isPositiveInt(segments[3])
        ) {
            return createLink('dynamic', segments[3], groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    const routeSegments = stripBilibiliLocalePrefix(segments)
    const root = (routeSegments[0] || '').toLowerCase()
    const seg1 = routeSegments[1] || ''
    const seg1Lower = seg1.toLowerCase()
    const seg2 = routeSegments[2] || ''
    const seg2Lower = seg2.toLowerCase()

    if (root === 'space' && isPositiveInt(seg1)) {
        return parseSpaceRoute(seg1, routeSegments.slice(2), parsed, tokenInfo, groupId)
    }

    if (root === 'video') {
        const videoId = parseVideoId(seg1)
        if (videoId) {
            return createLink('video', videoId, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (root === 's' && seg1Lower === 'video') {
        const videoId = parseVideoId(seg2)
        if (videoId) {
            return createLink('video', videoId, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (root === 'bangumi') {
        if (seg1Lower === 'play') {
            const ssId = parsePrefixedPositiveInt(seg2, 'ss')
            if (ssId) {
                return createLink('bangumi', ssId, groupId, normalizedToken, {}, normalizedToken)
            }
            const epId = parsePrefixedPositiveInt(seg2, 'ep')
            if (epId) {
                return createLink('ep', epId, groupId, normalizedToken, {}, normalizedToken)
            }
        }
        if (seg1Lower === 'media') {
            const mdId = parsePrefixedPositiveInt(seg2, 'md')
            if (mdId) {
                return createLink('media', mdId, groupId, normalizedToken, {}, normalizedToken)
            }
        }
        return null
    }

    if (root === 'play') {
        const ssId = parsePrefixedPositiveInt(seg1, 'ss')
        if (ssId) {
            return createLink('bangumi', ssId, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (root === 'dynamic' && isPositiveInt(seg1)) {
        return createLink('dynamic', seg1, groupId, normalizedToken, {}, normalizedToken)
    }

    if (root === 'opus' && isPositiveInt(seg1)) {
        return createLink('opus', seg1, groupId, normalizedToken, {}, normalizedToken)
    }

    if (root === 'read') {
        const cvId = parsePrefixedPositiveInt(seg1, 'cv')
        if (cvId) {
            return createLink('article', cvId, groupId, normalizedToken, {}, normalizedToken)
        }
        if (seg1Lower === 'mobile') {
            const mobileId = isPositiveInt(seg2) ? seg2 : parsed.searchParams.get('id')
            if (isPositiveInt(mobileId)) {
                return createLink('article', mobileId, groupId, normalizedToken, {}, normalizedToken)
            }
        }
        if (seg1Lower === 'readlist') {
            const rlId = parsePrefixedPositiveInt(seg2, 'rl')
            if (rlId) {
                return createLink('article_list', rlId, groupId, normalizedToken, {}, normalizedToken)
            }
        }
        return null
    }

    if (root === 'audio') {
        const auId = parsePrefixedPositiveInt(seg1, 'au')
        if (auId) {
            return createLink('audio', auId, groupId, normalizedToken, {}, normalizedToken)
        }
        const amId = parsePrefixedPositiveInt(seg1, 'am')
        if (amId) {
            return createLink('audio_list', amId, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (root === 'medialist') {
        if (seg1Lower === 'detail') {
            const mlId = parsePrefixedPositiveInt(seg2, 'ml')
            if (mlId) {
                return createLink('favorite_list', mlId, groupId, normalizedToken, {}, normalizedToken)
            }
        }
        if (seg1Lower === 'play' && seg2) {
            const businessId = parsed.searchParams.get('business_id')
            if (isPositiveInt(businessId)) {
                return createLink('channel_series', businessId, groupId, normalizedToken, {
                    url: urlCandidate,
                    uid: seg2,
                    seriesId: businessId,
                    seriesType: 'series',
                    uniqueId: `series:${seg2}:${businessId}`
                }, normalizedToken)
            }
            const mlId = parsePrefixedPositiveInt(seg2, 'ml')
            if (mlId) {
                return createLink('favorite_list', mlId, groupId, normalizedToken, {}, normalizedToken)
            }
        }
        return null
    }

    if (root === 'h5' && seg1Lower === 'note-app' && seg2Lower === 'view') {
        const cvid = parsed.searchParams.get('cvid')
        if (isPositiveInt(cvid)) {
            return createLink('note', cvid, groupId, normalizedToken, {
                url: urlCandidate,
                uniqueId: cvid
            }, normalizedToken)
        }
        return null
    }

    if (
        (root === 'v' && seg1Lower === 'topic' && seg2Lower === 'detail')
        || (host === 'm.bilibili.com' && root === 'topic-detail')
    ) {
        const topicId = parsed.searchParams.get('topic_id')
        if (isPositiveInt(topicId)) {
            return createLink('topic', topicId, groupId, normalizedToken, {
                url: urlCandidate,
                uniqueId: topicId
            }, normalizedToken)
        }
        return null
    }

    if (root === 'list' && seg1) {
        const seriesId = parsed.searchParams.get('sid')
        if (isPositiveInt(seriesId)) {
            return createLink('channel_series', seriesId, groupId, normalizedToken, {
                url: urlCandidate,
                uid: seg1,
                seriesId,
                seriesType: 'series',
                uniqueId: `series:${seg1}:${seriesId}`
            }, normalizedToken)
        }
        const bvid = parseVideoId(parsed.searchParams.get('bvid') || '')
        if (bvid) {
            return createLink('video', bvid, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (root === 'festival') {
        const bvid = parseVideoId(parsed.searchParams.get('bvid') || '')
        if (bvid) {
            return createLink('video', bvid, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (root === 'cheese' && seg1Lower === 'play' && seg2) {
        const epId = parsePrefixedPositiveInt(seg2, 'ep')
        if (epId) {
            return createLink('cheese_video', epId, groupId, normalizedToken, {
                url: urlCandidate,
                epId,
                uniqueId: `ep:${epId}`
            }, normalizedToken)
        }
        const seasonId = parsePrefixedPositiveInt(seg2, 'ss')
        if (seasonId) {
            return createLink('cheese_video', seasonId, groupId, normalizedToken, {
                url: urlCandidate,
                seasonId,
                uniqueId: `season:${seasonId}`
            }, normalizedToken)
        }
        return null
    }

    return null
}

function parseBilibiliShortUrl(segments, tokenInfo, groupId) {
    if (segments.length !== 1) {
        return null
    }
    const videoId = parseVideoId(segments[0])
    if (videoId) {
        return createLink('video', videoId, groupId, tokenInfo.normalizedToken, {}, tokenInfo.normalizedToken)
    }
    return null
}

function parseDouyinUrl(host, segments, tokenInfo, groupId) {
    const { normalizedToken } = tokenInfo

    if (host === 'v.douyin.com' || host === 'jx.douyin.com') {
        const code = segments[0] || ''
        if (/^[a-zA-Z0-9_-]{5,20}$/.test(code)) {
            return createLink('douyin_short', code, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (matchesDomain(host, 'douyin.com')) {
        if (segments.length < 2) {
            return null
        }
        const id = segments[segments.length - 1]
        const kind = (segments[segments.length - 2] || '').toLowerCase()
        const prefixSegments = segments.slice(0, -2)
        if (
            /^\d{15,20}$/.test(id)
            && (kind === 'video' || kind === 'note')
            && prefixSegments.every((seg) => /^[a-z]+$/i.test(seg))
        ) {
            return createLink(kind === 'note' ? 'douyin_note' : 'douyin_video', id, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (matchesDomain(host, 'iesdouyin.com')) {
        if (segments.length < 3 || (segments[0] || '').toLowerCase() !== 'share') {
            return null
        }
        const id = segments[segments.length - 1]
        const kind = (segments[segments.length - 2] || '').toLowerCase()
        const middleSegments = segments.slice(1, -2)
        if (
            /^\d{15,20}$/.test(id)
            && (kind === 'video' || kind === 'note')
            && middleSegments.every((seg) => /^[a-z]+$/i.test(seg))
        ) {
            return createLink(kind === 'note' ? 'douyin_note' : 'douyin_video', id, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    return null
}

function parseXiaohongshuNoteFromParsed(parsed, depth = 0) {
    const host = parsed.hostname.replace(/\.$/, '').toLowerCase()
    if (!matchesDomain(host, 'xiaohongshu.com')) {
        return null
    }
    const segments = parsed.pathname.split('/').filter(Boolean)
    const seg0 = (segments[0] || '').toLowerCase()
    const seg1 = (segments[1] || '').toLowerCase()

    if (seg0 === 'explore' && /^[0-9a-f]{24}$/i.test(segments[1] || '')) {
        return { noteId: segments[1], queryString: parsed.search || '' }
    }
    if (seg0 === 'discovery' && seg1 === 'item' && /^[0-9a-f]{24}$/i.test(segments[2] || '')) {
        return { noteId: segments[2], queryString: parsed.search || '' }
    }
    if (seg0 === 'user' && seg1 === 'profile' && segments[2] && /^[0-9a-f]{24}$/i.test(segments[3] || '')) {
        return { noteId: segments[3], queryString: parsed.search || '' }
    }

    if (seg0 === 'login' && depth < 2) {
        const redirectPath = parsed.searchParams.get('redirectPath')
        if (!redirectPath) {
            return null
        }
        const candidates = [redirectPath]
        try {
            const decoded = decodeURIComponent(redirectPath)
            if (decoded !== redirectPath) candidates.push(decoded)
        } catch (_error) {
            // URLSearchParams already decoded once; keep raw value when double-decoding fails.
        }
        for (const candidate of candidates) {
            try {
                const nested = new URL(normalizeUrlToken(candidate), 'https://www.xiaohongshu.com')
                const resolved = parseXiaohongshuNoteFromParsed(nested, depth + 1)
                if (resolved) {
                    return resolved
                }
            } catch (_error) {
                // Ignore malformed nested redirectPath.
            }
        }
    }

    return null
}

function parseXiaohongshuUrl(parsed, host, tokenInfo, groupId) {
    const { normalizedToken } = tokenInfo

    if (host === 'xhslink.com' || host === 'xhslink.cn') {
        const rawPath = parsed.pathname.replace(/^\/+/, '')
        if (!rawPath || rawPath.includes('..')) {
            return null
        }
        const shortId = `${rawPath}${parsed.search || ''}`
        if (shortId.length >= 5) {
            return createLink('xhs_short', shortId, groupId, normalizedToken, {}, normalizedToken)
        }
        return null
    }

    if (matchesDomain(host, 'xiaohongshu.com')) {
        const extracted = parseXiaohongshuNoteFromParsed(parsed)
        if (extracted) {
            return createLink('xhs_note', extracted.noteId, groupId, normalizedToken, {
                queryString: extracted.queryString
            }, normalizedToken)
        }
        return null
    }

    return null
}

function parseStructuredToken(tokenInfo, groupId) {
    if (!tokenInfo?.normalizedToken) {
        return { handled: false, link: null }
    }

    const isUrl = typeof tokenInfo.isUrl === 'boolean'
        ? tokenInfo.isUrl
        : isUrlLikeToken(tokenInfo.normalizedToken)

    if (!isUrl) {
        return { handled: false, link: null }
    }

    let parsed
    try {
        parsed = new URL(tokenInfo.urlCandidate)
    } catch (_error) {
        return { handled: true, link: null }
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { handled: true, link: null }
    }

    const host = parsed.hostname.replace(/\.$/, '').toLowerCase()
    const segments = parsed.pathname.split('/').filter(Boolean)

    if (matchesDomain(host, 'bilibili.com')) {
        return {
            handled: true,
            link: parseBilibiliUrl(parsed, host, segments, tokenInfo, groupId)
        }
    }

    if (host === 'b23.tv' || host === 'bili2233.cn') {
        return {
            handled: true,
            link: parseBilibiliShortUrl(segments, tokenInfo, groupId)
        }
    }

    if (matchesDomain(host, 'douyin.com') || matchesDomain(host, 'iesdouyin.com')) {
        return {
            handled: true,
            link: parseDouyinUrl(host, segments, tokenInfo, groupId)
        }
    }

    if (matchesDomain(host, 'xiaohongshu.com') || host === 'xhslink.com' || host === 'xhslink.cn') {
        return {
            handled: true,
            link: parseXiaohongshuUrl(parsed, host, tokenInfo, groupId)
        }
    }

    // 任意已识别为合法 URL 的第三方域名均在此终止，绝不回落到纯文本短码扫描。
    return { handled: true, link: null }
}

module.exports = {
    normalizeUrlToken,
    extractUrlSpans,
    buildTokenInfo,
    createLink,
    parseStructuredToken,
    parseVideoId,
    EXTERNAL_DOMAINS,
    KNOWN_DOMAINS
}
