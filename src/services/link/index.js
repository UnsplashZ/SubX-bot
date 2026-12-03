'use strict'

const notificationService = require('../notificationService')
const { extractLinksFromMessage } = require('./linkExtractor')
const { buildTokenInfo, normalizeUrlToken, parseStructuredToken } = require('./structuredLinkParser')
const linkCacheService = require('./linkCacheService')
const { processLinkDescriptors } = require('./linkPipeline')
const { normalizeIncomingMessage } = require('./messageLinkNormalizer')
const { shortLinkRegex, expandShortUrl, isResolvedLink } = require('./shortLinkExpander')
const config = require('../../config')
const redirectResolver = require('./urlRedirectResolver')

async function defaultSendGroupMessage(ws, groupId, messageChain, userId = null) {
    if (typeof groupId === 'string' && groupId.startsWith('private_')) {
        const realUserId = groupId.replace('private_', '')
        await notificationService.sendPrivateMessage(ws, realUserId, messageChain, 'LinkHandler', true)
        return
    }

    if (groupId) {
        await notificationService.sendGroupMessage(ws, groupId, messageChain, 'LinkHandler', true)
        return
    }

    if (userId) {
        await notificationService.sendPrivateMessage(ws, userId, messageChain, 'LinkHandler', true)
    }
}

async function defaultSendGroupMessageWithFallback(ws, groupId, base64Image, url, userId = null) {
    return defaultSendGroupMessage(ws, groupId, [
        { type: 'image', data: { file: `base64://${base64Image}` } },
        { type: 'text', data: { text: `${url}` } }
    ], userId)
}

function cacheResolvedText(text, groupId, traceContext = null) {
    if (!text || !groupId) {
        return {
            addedCount: 0,
            cacheKeys: []
        }
    }

    const links = extractLinksFromMessage(text, groupId, traceContext)
    const cacheKeys = []

    for (const descriptor of links) {
        const cacheKey = linkCacheService.markProcessedDescriptor(descriptor)
        if (cacheKey) {
            cacheKeys.push(cacheKey)
        }
    }

    return {
        addedCount: cacheKeys.length,
        cacheKeys
    }
}

function isDescriptorEnabled(descriptor, groupId) {
    if (descriptor.type.startsWith('douyin_')) {
        return config.isExternalParserEnabledForGroup(String(groupId), 'douyinEnabled', config.externalParsers?.douyin?.enabled ?? false)
    }
    if (descriptor.type.startsWith('xhs_')) {
        return config.isExternalParserEnabledForGroup(String(groupId), 'xiaohongshuEnabled', config.externalParsers?.xiaohongshu?.enabled ?? false)
    }
    return true
}

function normalizeMessageText(message) {
    return message.replace(/\[CQ:[^\]]+\]/g, '')
        .replace(/\[[^\]]*\]\(\s*(<[^>]+>|https?:\/\/[^\s)]+)\s*\)/gi, (_match, target) => target.replace(/^<|>$/g, ''))
}

async function probeCandidates(text, localDescriptors, options) {
    const consumedUrls = new Set(localDescriptors.flatMap(descriptor => redirectResolver.extractCandidateUrls(descriptor.sourceToken))
        .map(url => normalizeUrlToken(url))
        .filter(url => {
            const directDescriptors = extractLinksFromMessage(url.split(/[?#]/, 1)[0], null, null, { silent: true })
            if (redirectResolver.shouldProbeUrl(url, { probeMode: 'whitelist' })) {
                return directDescriptors.some(descriptor => ['douyin_short', 'xhs_short'].includes(descriptor.type))
            }
            return directDescriptors.length > 0 || Boolean(parseStructuredToken(buildTokenInfo(url), null).link)
        }))
    const candidates = redirectResolver.extractCandidateUrls(text)
        .filter(url => !consumedUrls.has(normalizeUrlToken(url)) && redirectResolver.shouldProbeUrl(url, options))
        .slice(0, options.maxUrlsPerMessage ?? 3)
    const deadline = Date.now() + (options.timeoutMs ?? 3000)
    const resolved = new Array(candidates.length)
    let nextIndex = 0
    async function worker() {
        while (nextIndex < candidates.length && Date.now() < deadline) {
            const index = nextIndex++
            const url = candidates[index]
            const hostname = new URL(url).hostname.replace(/\.$/, '').toLowerCase()
            const landing = await redirectResolver.resolveUrl(url, {
                ...options,
                deadline,
                stopPredicate: isResolvedLink,
                fallbackGetOnNonRedirect: /^(?:v|jx)\.douyin\.com$|^xhslink\.(?:com|cn)$/.test(hostname)
            })
            if (landing !== url && isResolvedLink(landing)) resolved[index] = landing
        }
    }
    await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, worker))
    return [...new Set(resolved.filter(Boolean))]
}

async function expandShortLinks(rawMessage, options = {}) {
    let preparedRawMessage = typeof rawMessage === 'string' ? rawMessage : String(rawMessage || '')
    if (!preparedRawMessage) {
        return preparedRawMessage
    }

    const text = normalizeMessageText(preparedRawMessage)
    const descriptors = extractLinksFromMessage(text, options.groupId, options.traceContext)
    const expanded = await probeCandidates(text, descriptors, { ...config.linkResolver, ...options })
    if (expanded.length) preparedRawMessage += ` ${expanded.join(' ')}`
    return preparedRawMessage
}

async function prepareIncomingMessageLinks({ rawMessage, messageSegments = [], groupId = null, traceContext = null } = {}) {
    let preparedRawMessage = typeof rawMessage === 'string' ? rawMessage : String(rawMessage || '')

    const normalized = normalizeIncomingMessage({
        rawMessage: preparedRawMessage,
        messageSegments,
        traceContext
    })
    preparedRawMessage = normalized.rawMessage
    let safeRawMessage = normalizeMessageText(preparedRawMessage)
    const localDescriptors = extractLinksFromMessage(safeRawMessage, groupId, traceContext)
    const allDescriptors = [...localDescriptors]
    const resolverOptions = config.linkResolver || {}
    if (resolverOptions.probeUnknownUrls !== false) {
        const expanded = await probeCandidates(safeRawMessage, localDescriptors, {
            ...resolverOptions,
            scope: traceContext?.scope || ''
        })
        const enabledUrls = expanded.filter(url => {
            const descriptors = extractLinksFromMessage(url, groupId, traceContext)
                .filter(descriptor => isDescriptorEnabled(descriptor, groupId))
            allDescriptors.push(...descriptors)
            return descriptors.length > 0
        })
        if (enabledUrls.length) {
            preparedRawMessage += ` ${enabledUrls.join(' ')}`
            safeRawMessage += ` ${enabledUrls.join(' ')}`
        }
    }
    const descriptorsByKey = new Map()
    for (const descriptor of allDescriptors) {
        if (!isDescriptorEnabled(descriptor, groupId)) continue
        const existing = descriptorsByKey.get(descriptor.cacheKey)
        if (!existing || (descriptor.type === 'xhs_note'
            && !new URLSearchParams(existing.meta.queryString).get('xsec_token')
            && new URLSearchParams(descriptor.meta.queryString).get('xsec_token'))) {
            descriptorsByKey.set(descriptor.cacheKey, descriptor)
        }
    }
    const descriptors = [...descriptorsByKey.values()]

    return {
        rawMessage: preparedRawMessage,
        safeRawMessage,
        descriptors
    }
}

async function handleIncomingMessageLinks({
    ws,
    groupId,
    userId,
    descriptors,
    traceContext = null,
    messageId = null,
    sendGroupMessage = defaultSendGroupMessage,
    sendGroupMessageWithFallback = defaultSendGroupMessageWithFallback
} = {}) {
    const result = await processLinkDescriptors(descriptors, {
        ws,
        groupId,
        userId,
        traceContext,
        messageId,
        scope: traceContext?.scope || ''
    }, {
        logContext: {
            scope: traceContext?.scope || '',
            messageId: messageId || '',
            groupId,
            userId
        },
        sendGroupMessage,
        sendGroupMessageWithFallback
    })

    return result
}

module.exports = {
    cacheResolvedText,
    expandShortLinks,
    prepareIncomingMessageLinks,
    handleIncomingMessageLinks,
    extractLinksFromMessage,
    expandShortUrl,
    shortLinkRegex,
    isCached: linkCacheService.isCached.bind(linkCacheService),
    markProcessed: linkCacheService.markProcessed.bind(linkCacheService),
    markProcessedDescriptor: linkCacheService.markProcessedDescriptor.bind(linkCacheService),
    cleanupExpired: linkCacheService.cleanupExpired.bind(linkCacheService),
    processLinkDescriptors,
    __resetCacheForTests: linkCacheService.__resetForTests.bind(linkCacheService),
    __setCacheTimeForTests: linkCacheService.__setCacheTimeForTests.bind(linkCacheService)
}
