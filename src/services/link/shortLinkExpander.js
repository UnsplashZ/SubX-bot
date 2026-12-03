'use strict'

const { resolveUrl } = require('./urlRedirectResolver')
const { extractLinksFromMessage } = require('./linkExtractor')

const shortLinkRegex = /https?:\/\/(?:b23\.tv|bili2233\.cn)\/[a-zA-Z0-9]+/i

function isResolvedLink(url) {
    return extractLinksFromMessage(url, null, null, { silent: true })
        .some(descriptor => !['douyin_short', 'xhs_short'].includes(descriptor.type))
}

function expandShortUrl(shortUrl, options = {}) {
    const normalized = String(shortUrl || '')
    return resolveUrl(/^https?:\/\//i.test(normalized) ? normalized : `https://${normalized}`, {
        stopPredicate: isResolvedLink,
        ...options
    })
}

module.exports = {
    shortLinkRegex,
    expandShortUrl,
    isResolvedLink
}
