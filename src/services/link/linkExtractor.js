'use strict'

const logger = require('../../utils/logger')
const runtimeMetricsService = require('../runtimeMetricsService')
const {
    buildTokenInfo,
    extractUrlSpans,
    parseStructuredToken,
    KNOWN_DOMAINS
} = require('./structuredLinkParser')
const { parseBareCodes, hasStandaloneBareCode } = require('./regexLinkParser')

const MAX_MESSAGE_LENGTH = 10000

function normalizeMarkdownLinks(message) {
    // Markdown 标签可能包含空格，先替换成真实目标 URL 并与相邻文本留出边界，再交给结构化解析器。
    return message.replace(/\[[^\]]*\]\(\s*(<[^>]+>|https?:\/\/[^\s)]+)\s*\)/gi, (_match, target) =>
        ` ${target.replace(/^<|>$/g, '')} `
    )
}

function getScope(traceContext = null) {
    return traceContext?.scope || ''
}

function isKnownPlatformUrl(tokenInfo) {
    if (!tokenInfo?.isUrl) {
        return false
    }
    try {
        const host = new URL(tokenInfo.urlCandidate).hostname.replace(/\.$/, '').toLowerCase()
        return KNOWN_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))
    } catch (_error) {
        return false
    }
}

function appendUniqueLink(links, link) {
    if (!link) {
        return
    }

    const duplicateLink = links.some((existingLink) =>
        existingLink.type === link.type
        && existingLink.cacheKey === link.cacheKey
        && existingLink.sourceToken === link.sourceToken
    )

    if (!duplicateLink) {
        links.push(link)
    }
}

function extractLinksFromMessage(rawMessage, groupId, traceContext = null, options = {}) {
    const silent = Boolean(options.silent)
    const startedAt = Date.now()
    const scope = getScope(traceContext)
    if (!rawMessage || typeof rawMessage !== 'string') {
        if (!silent) {
            logger.logEvent('debug', 'LINK', scope, 'extract-skipped', {
                groupId,
                reason: 'invalid_message_type',
                valueType: typeof rawMessage
            })
            runtimeMetricsService.record('linkParsing', {
                ok: true,
                durationMs: Date.now() - startedAt,
                latest: '跳过'
            })
        }
        return []
    }

    let message = rawMessage
    if (message.length > MAX_MESSAGE_LENGTH) {
        logger.logEvent('warn', 'LINK', scope, 'message-truncated', {
            groupId,
            originalLength: message.length,
            truncatedLength: MAX_MESSAGE_LENGTH
        })
        message = message.substring(0, MAX_MESSAGE_LENGTH)
    }

    const normalizedMessage = normalizeMarkdownLinks(message)
    const { urlTokens, plainText } = extractUrlSpans(normalizedMessage)
    const urlTokenInfos = urlTokens.map((token) => buildTokenInfo(token)).filter(Boolean)

    const hasKnownPlatformLink = urlTokenInfos.some((tokenInfo) => isKnownPlatformUrl(tokenInfo))
    const hasBilibiliContext = /bilibili|b23\.tv|bili2233\.cn/i.test(normalizedMessage)
    const hasBareCode = hasStandaloneBareCode(plainText)

    if (!hasKnownPlatformLink && !hasBilibiliContext && !hasBareCode) {
        if (!silent) {
            logger.logEvent('debug', 'LINK', scope, 'extract-skipped', {
                groupId,
                reason: 'domain_not_found'
            })
            runtimeMetricsService.record('linkParsing', {
                ok: true,
                durationMs: Date.now() - startedAt,
                latest: '无链接'
            })
        }
        return []
    }

    const links = []

    // 第一通道：所有 URL 统一走 WHATWG URL 结构化路由，绝不回落到纯文本正则扫描。
    for (const tokenInfo of urlTokenInfos) {
        const structuredResult = parseStructuredToken(tokenInfo, groupId)
        appendUniqueLink(links, structuredResult.link)
    }

    // 第二通道：仅在剔除全部 URL 后的纯文本中识别独立短码（AU/AM/RL/ML 及 B 站语境下的 BV/av）。
    const bareCodeLinks = parseBareCodes(plainText, groupId, {
        allowVideoIds: hasBilibiliContext
    })
    for (const link of bareCodeLinks) {
        appendUniqueLink(links, link)
    }

    if (!silent) {
        logger.logEvent('info', 'LINK', scope, 'extract', {
            groupId,
            count: links.length
        })
        runtimeMetricsService.record('linkParsing', {
            ok: true,
            durationMs: Date.now() - startedAt,
            latest: links.length > 0 ? `解析 ${links.length} 个` : '无链接'
        })
    }
    return links
}

module.exports = {
    extractLinksFromMessage,
    appendUniqueLink,
    buildTokenInfo
}
