'use strict'

const dns = require('dns')
const http = require('http')
const https = require('https')
const net = require('net')
const logger = require('../../utils/logger')

const KNOWN_SHORT_HOSTS = new Set(['b23.tv', 'bili2233.cn', 'v.douyin.com', 'jx.douyin.com', 'xhslink.com', 'xhslink.cn'])
const FAST_HOSTS = new Set([...KNOWN_SHORT_HOSTS, 't.cn', 'dwz.cn', 'url.cn', 'bit.ly', 'tinyurl.com'])
const STATIC_EXTENSION = /\.(?:png|jpe?g|gif|webp|svg|ico|mp4|mp3|wav|pdf|zip|rar|7z|tar|gz|apk|exe|dmg|css|js|json|xml|txt)$/i
const PAGE_EXTENSION = /\.(?:html?|php|aspx|jsp)$/i
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const urlCache = new Map()
const domainCache = new Map()
const inFlight = new Map()
let predicateIds = new WeakMap()
let nextPredicateId = 0

function putLru(cache, key, value, limit) {
    cache.delete(key)
    cache.set(key, value)
    if (cache.size > limit) cache.delete(cache.keys().next().value)
}

function getLru(cache, key) {
    const entry = cache.get(key)
    if (!entry) return null
    if (entry.expiresAt <= Date.now()) {
        cache.delete(key)
        return null
    }
    cache.delete(key)
    cache.set(key, entry)
    return entry
}

function ipv4Number(address) {
    return address.split('.').reduce((value, octet) => value * 256 + Number(octet), 0)
}

function ipv6Number(address) {
    let normalized = address
    if (normalized.includes('.')) {
        const separator = normalized.lastIndexOf(':')
        const ipv4 = ipv4Number(normalized.slice(separator + 1))
        normalized = `${normalized.slice(0, separator)}:${Math.floor(ipv4 / 65536).toString(16)}:${(ipv4 % 65536).toString(16)}`
    }
    const [left, right] = normalized.split('::')
    const head = left ? left.split(':') : []
    const tail = right ? right.split(':') : []
    const parts = right === undefined ? head : [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail]
    return parts.reduce((value, part) => (value << 16n) + BigInt(`0x${part}`), 0n)
}

function isPublicAddress(address) {
    const family = net.isIP(address)
    if (family === 4) {
        const value = ipv4Number(address)
        return ![
            ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
            ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
            ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
            ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
        ].some(([base, prefix]) => Math.floor(value / 2 ** (32 - prefix)) === Math.floor(ipv4Number(base) / 2 ** (32 - prefix)))
    }
    if (family !== 6 || address.includes('%')) return false
    const value = ipv6Number(address)
    if (value >> 32n === 0xffffn) {
        const ipv4 = Number(value & 0xffffffffn)
        return isPublicAddress([24, 16, 8, 0].map(shift => (ipv4 >>> shift) & 255).join('.'))
    }
    if (value >> 125n !== 1n) return false
    return ![
        ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]
    ].some(([base, prefix]) => value >> BigInt(128 - prefix) === ipv6Number(base) >> BigInt(128 - prefix))
}

function parseSafeUrl(value, allowedHosts) {
    const parsed = new URL(value)
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase()
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.port || parsed.username || parsed.password
        || (net.isIP(hostname) && !isPublicAddress(hostname))) {
        const error = new Error('Unsafe redirect URL')
        error.code = 'SSRF_BLOCKED'
        throw error
    }
    if (allowedHosts && !allowedHosts.has(hostname)) {
        const error = new Error('Redirect host is not allowed')
        error.code = 'HOST_NOT_ALLOWED'
        throw error
    }
    parsed.hash = ''
    return { parsed, hostname }
}

function withinDeadline(promise, deadline) {
    return new Promise((resolve, reject) => {
        const remaining = deadline - Date.now()
        if (remaining <= 0) {
            reject(new Error('Redirect probe timed out'))
            return
        }
        const timer = setTimeout(() => reject(new Error('Redirect probe timed out')), remaining)
        Promise.resolve(promise).then(resolve, reject).finally(() => clearTimeout(timer))
    })
}

async function requestHeaders(target, method, options, deadline) {
    const { parsed, hostname } = parseSafeUrl(target, options.allowedHosts)
    const hopDeadline = Math.min(deadline, Date.now() + (options.hopTimeoutMs ?? 2000))
    if (hopDeadline <= Date.now()) throw new Error('Redirect probe timed out')
    const lookup = options.lookup || ((host, settings) => dns.promises.lookup(host, settings))
    const addresses = await withinDeadline(lookup(hostname, { all: true }), hopDeadline)
    if (!Array.isArray(addresses) || addresses.length === 0 || addresses.some(entry => !isPublicAddress(entry.address)
        || entry.family !== net.isIP(entry.address))) {
        const error = new Error('DNS resolved to an unsafe address')
        error.code = 'SSRF_BLOCKED'
        throw error
    }
    const pinnedLookup = (_hostname, settings, callback) => {
        if (typeof settings === 'function') {
            callback = settings
            settings = {}
        }
        const family = typeof settings === 'number' ? settings : settings.family
        const candidates = addresses.filter(entry => !family || entry.family === family)
        if (!candidates.length) {
            callback(new Error('No validated address for requested family'))
        } else if (settings.all) {
            callback(null, candidates)
        } else {
            callback(null, candidates[0].address, candidates[0].family)
        }
    }
    return new Promise((resolve, reject) => {
        let request
        let settled = false
        const finish = (error, response) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            if (error) reject(error)
            else resolve(response)
            request?.destroy()
        }
        const remaining = hopDeadline - Date.now()
        const timer = setTimeout(() => finish(new Error('Redirect probe timed out')), Math.max(0, remaining))
        if (remaining <= 0) {
            finish(new Error('Redirect probe timed out'))
            return
        }
        try {
            const send = parsed.protocol === 'https:' ? (options.httpsRequest || https.request) : (options.httpRequest || http.request)
            request = send(parsed.href, {
                method,
                timeout: remaining,
                agent: false,
                lookup: pinnedLookup,
                headers: { 'User-Agent': /^xhslink\.(com|cn)$/.test(hostname) ? IOS_UA : DESKTOP_UA }
            }, response => {
                response.resume()
                finish(null, { statusCode: response.statusCode, location: response.headers.location })
            })
            request.on('error', error => finish(error))
            request.on('timeout', () => finish(new Error('Redirect probe timed out')))
            if (settled) request.destroy()
            else request.end()
        } catch (error) {
            finish(error)
        }
    })
}

function recordDomain(hostname, noRedirectSuccess) {
    if (FAST_HOSTS.has(hostname)) return
    const previous = getLru(domainCache, hostname)
    if (!noRedirectSuccess) {
        domainCache.delete(hostname)
        return
    }
    putLru(domainCache, hostname, {
        misses: (previous?.misses || 0) + 1,
        expiresAt: Date.now() + 6 * 60 * 60 * 1000
    }, 500)
}

async function followRedirects(initialUrl, options, deadline) {
    let currentUrl = initialUrl
    let redirects = 0
    let statusCode = null
    let interrupted = false
    const visitedUrls = new Set([initialUrl])
    const scope = options.scope || ''
    const initialHostname = new URL(initialUrl).hostname.replace(/\.$/, '').toLowerCase()
    logger.logEvent('debug', 'LINK', scope, 'probe-start', { hostname: initialHostname })
    try {
        for (let hop = 0; hop < (options.maxHops ?? 5); hop += 1) {
            let response = await requestHeaders(currentUrl, 'HEAD', options, deadline)
            if (!(response.statusCode >= 300 && response.statusCode < 400)
                && ([405, 501, 403].includes(response.statusCode) || options.fallbackGetOnNonRedirect)) {
                response = await requestHeaders(currentUrl, 'GET', options, deadline)
            }
            statusCode = response.statusCode
            if (!(statusCode >= 300 && statusCode < 400) || !response.location) break
            const { parsed } = parseSafeUrl(new URL(response.location, currentUrl).href, options.allowedHosts)
            const nextUrl = parsed.href
            if (visitedUrls.has(nextUrl)) break
            visitedUrls.add(nextUrl)
            currentUrl = nextUrl
            redirects += 1
            if (options.stopPredicate?.(currentUrl)) break
        }
    } catch (error) {
        interrupted = true
        logger.logEvent('debug', 'LINK', scope, error.code === 'SSRF_BLOCKED' ? 'probe-blocked-ssrf' : 'probe-miss', {
            hostname: new URL(currentUrl).hostname.replace(/\.$/, '').toLowerCase(),
            reason: error.code || 'request_failed'
        })
    }
    const positive = redirects > 0
    recordDomain(initialHostname, !interrupted && !positive && statusCode >= 200 && statusCode < 300)
    logger.logEvent('debug', 'LINK', scope, !interrupted && positive ? 'probe-hit' : 'probe-miss', { redirects })
    return { url: currentUrl, positive, cacheable: !interrupted }
}

function policyCacheKey(url, options) {
    if (options.stopPredicate && !predicateIds.has(options.stopPredicate)) {
        predicateIds.set(options.stopPredicate, ++nextPredicateId)
    }
    return JSON.stringify([url, options.maxHops ?? 5, Boolean(options.fallbackGetOnNonRedirect),
        options.allowedHosts ? [...options.allowedHosts].sort() : null, predicateIds.get(options.stopPredicate) || 0])
}

function resolveUrl(url, options = {}) {
    const original = String(url || '')
    let parsed
    let hostname
    try {
        ({ parsed, hostname } = parseSafeUrl(original, options.allowedHosts))
    } catch (error) {
        logger.logEvent('debug', 'LINK', options.scope || '', 'probe-blocked-ssrf', { reason: error.code || 'invalid_url' })
        return Promise.resolve(original)
    }
    const key = policyCacheKey(parsed.href, options)
    const cached = getLru(urlCache, key)
    if (cached) {
        logger.logEvent('debug', 'LINK', options.scope || '', 'probe-cache-hit', { hostname })
        return Promise.resolve(cached.url)
    }
    const deadline = Math.min(options.deadline ?? Infinity, Date.now() + (options.timeoutMs ?? 3000))
    if (inFlight.has(key)) {
        const active = inFlight.get(key)
        return deadline >= active.deadline ? active.promise : withinDeadline(active.promise, deadline).catch(() => original)
    }
    if (options.probeMode !== 'all' && getLru(domainCache, hostname)?.misses >= 3 && !FAST_HOSTS.has(hostname)) {
        logger.logEvent('debug', 'LINK', options.scope || '', 'probe-cache-hit', { hostname, cache: 'domain' })
        return Promise.resolve(original)
    }
    const pending = followRedirects(parsed.href, options, deadline).then(result => {
        if (result.cacheable) {
            putLru(urlCache, key, { url: result.url, expiresAt: Date.now() + (result.positive ? 30 : 15) * 60 * 1000 }, 1000)
        }
        return result.url
    }).finally(() => inFlight.delete(key))
    inFlight.set(key, { promise: pending, deadline })
    return pending
}

function extractCandidateUrls(text) {
    const pattern = /https?:\/\/[^\s<>"'\u3000-\u303f，。！？；：、“”‘’]+|(?<![\w./@-])(?:b23\.tv|bili2233\.cn|v\.douyin\.com|jx\.douyin\.com|xhslink\.(?:com|cn)|t\.cn|dwz\.cn|url\.cn|bit\.ly|tinyurl\.com)\/[^\s<>"'\u3000-\u303f，。！？；：、“”‘’]+/gi
    return [...new Set((String(text || '').match(pattern) || []).map(candidate => {
        const cleaned = candidate.replace(/[)\]}.,!?;:）】》」』]+$/g, '')
        return /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`
    }))]
}

function shouldProbeUrl(url, options = {}) {
    let target
    try {
        target = parseSafeUrl(url)
    } catch (_) {
        return false
    }
    const { parsed, hostname } = target
    if ((options.ignoredDomains || []).some(domain => {
        const ignored = domain.toLowerCase().replace(/^\.+|\.+$/g, '')
        return ignored && (hostname === ignored || hostname.endsWith(`.${ignored}`))
    })) return false
    const mode = options.probeMode || 'smart'
    if (mode === 'whitelist') return KNOWN_SHORT_HOSTS.has(hostname)
    if (mode === 'smart' && FAST_HOSTS.has(hostname)) return true
    let pathname
    try {
        pathname = decodeURIComponent(parsed.pathname)
    } catch (_) {
        return false
    }
    if (pathname === '/' || STATIC_EXTENSION.test(pathname)) return false
    if (mode === 'all') return true
    if (getLru(domainCache, hostname)?.misses >= 3) return false
    return pathname.split('/').filter(Boolean).length <= 2 && pathname.length <= 40
        && !PAGE_EXTENSION.test(pathname) && parsed.search.slice(1).length <= 128
}

function __resetCachesForTests() {
    urlCache.clear()
    domainCache.clear()
    inFlight.clear()
    predicateIds = new WeakMap()
    nextPredicateId = 0
}

module.exports = { resolveUrl, extractCandidateUrls, shouldProbeUrl, __resetCachesForTests }
