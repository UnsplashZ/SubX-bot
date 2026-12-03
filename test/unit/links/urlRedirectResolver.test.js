'use strict'

const assert = require('assert')
const dns = require('dns')
const http = require('http')
const https = require('https')
const resolver = require('../../../src/services/link/urlRedirectResolver')
const linkService = require('../../../src/services/link')
const config = require('../../../src/config')
const logger = require('../../../src/utils/logger')

const INITIAL = 'https://bili2233.cn/pj4kOE4'
const LANDING = 'https://www.bilibili.com/zh-Hans/video/BV1Da1uz3Eh9?from=share'
const PUBLIC_ADDRESSES = [{ address: '8.8.8.8', family: 4 }, { address: '2606:4700:4700::1111', family: 6 }]

function mockTransport(responses) {
    const calls = []
    const request = (url, options, callback) => {
        const call = { url, options, resumed: false, destroyed: false }
        calls.push(call)
        const handlers = {}
        const req = {
            on(event, handler) { handlers[event] = handler; return req },
            end() {
                const response = typeof responses === 'function' ? responses(call) : responses[calls.length - 1]
                if (response?.error) {
                    queueMicrotask(() => handlers.error(response.error))
                    return
                }
                if (response?.hang) return
                const complete = () => callback({
                    statusCode: response.statusCode ?? 200,
                    headers: response.location ? { location: response.location } : {},
                    resume() { call.resumed = true }
                })
                if (response.delay) setTimeout(complete, response.delay)
                else complete()
            },
            destroy() { call.destroyed = true }
        }
        return req
    }
    return { calls, request, options: { lookup: async () => PUBLIC_ADDRESSES, httpRequest: request, httpsRequest: request } }
}

describe('urlRedirectResolver', function () {
    beforeEach(() => resolver.__resetCachesForTests())
    afterEach(() => resolver.__resetCachesForTests())

    it('expands bili2233 and stops at a locally recognized localized Bilibili URL', async function () {
        const transport = mockTransport([{ statusCode: 302, location: LANDING }])
        const result = await resolver.resolveUrl(INITIAL, {
            ...transport.options,
            stopPredicate: url => linkService.extractLinksFromMessage(url, '10001').length > 0
        })
        assert.strictEqual(result, LANDING)
        assert.strictEqual(transport.calls.length, 1)
        assert.ok(transport.calls[0].resumed && transport.calls[0].destroyed)
    })

    it('follows relative, protocol-relative and HTTP redirects, preserving query parameters', async function () {
        const transport = mockTransport([
            { statusCode: 302, location: '../next?key=1' },
            { statusCode: 307, location: '//other.example/end' },
            { statusCode: 308, location: 'https://final.example/done' },
            { statusCode: 200 }
        ])
        assert.strictEqual(await resolver.resolveUrl('http://short.example/start/path', transport.options), 'https://final.example/done')
        assert.deepStrictEqual(transport.calls.map(call => call.url), [
            'http://short.example/start/path', 'http://short.example/next?key=1',
            'http://other.example/end', 'https://final.example/done'
        ])
        assert.ok(transport.calls.every(call => call.resumed && call.destroyed))
    })

    for (const statusCode of [405, 501, 403]) {
        it(`falls back to GET once after HEAD ${statusCode} and never reads the body`, async function () {
            const transport = mockTransport([{ statusCode }, { statusCode: 302, location: LANDING }])
            assert.strictEqual(await resolver.resolveUrl(INITIAL, { ...transport.options, stopPredicate: () => true }), LANDING)
            assert.deepStrictEqual(transport.calls.map(call => call.options.method), ['HEAD', 'GET'])
            assert.ok(transport.calls.every(call => call.resumed && call.destroyed))
        })
    }

    it('only uses fallback on other non-redirect responses when opted in, with the xhs iOS UA', async function () {
        const transport = mockTransport([{ statusCode: 200 }, { statusCode: 200 }])
        await resolver.resolveUrl('https://xhslink.com/abc123', { ...transport.options, fallbackGetOnNonRedirect: true })
        assert.deepStrictEqual(transport.calls.map(call => call.options.method), ['HEAD', 'GET'])
        assert.ok(transport.calls.every(call => call.options.headers['User-Agent'].includes('iPhone')))
    })

    const unsafeAddresses = [
        '0.1.2.3', '10.0.0.1', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1',
        '192.168.1.1', '192.0.0.1', '192.0.2.1', '198.18.0.1', '198.51.100.1', '203.0.113.1',
        '224.0.0.1', '240.0.0.1', '255.255.255.255', '::', '::1', 'fc00::1', 'fe80::1', 'ff02::1',
        '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a00:1', '::127.0.0.1', '64:ff9b::7f00:1',
        '2002:7f00:1::', '2001:db8::1'
    ]
    for (const address of unsafeAddresses) {
        it(`rejects private or reserved IP literal ${address} before DNS or HTTP`, async function () {
            const url = `http://${address.includes(':') ? `[${address}]` : address}/secret`
            const result = await resolver.resolveUrl(url, {
                lookup: () => assert.fail('Unsafe literal reached DNS'),
                httpRequest: () => assert.fail('Unsafe literal reached HTTP')
            })
            assert.strictEqual(result, url)
        })
    }

    for (const url of ['http://example.com:443/path', 'https://example.com:80/path', 'https://example.com:8443/path', 'ftp://example.com/path', 'https://user:secret@example.com/path', 'http://2130706433/path', 'http://0x7f000001/path']) {
        it(`rejects unsafe URL ${url}`, async function () {
            assert.strictEqual(await resolver.resolveUrl(url, { lookup: () => assert.fail('Unexpected DNS') }), url)
        })
    }

    it('accepts explicit default ports and pins all validated addresses without a second lookup', async function () {
        let lookups = 0
        const transport = mockTransport([{ statusCode: 200 }])
        await resolver.resolveUrl('https://example.com:443/path', {
            ...transport.options,
            lookup: async (host, settings) => {
                lookups++
                assert.strictEqual(host, 'example.com')
                assert.deepStrictEqual(settings, { all: true })
                return PUBLIC_ADDRESSES
            }
        })
        const { lookup, agent } = transport.calls[0].options
        assert.strictEqual(agent, false)
        lookup('example.com', { all: true }, (error, addresses) => {
            assert.ifError(error)
            assert.deepStrictEqual(addresses, PUBLIC_ADDRESSES)
        })
        lookup('example.com', { family: 6 }, (error, address, family) => {
            assert.ifError(error)
            assert.strictEqual(address, PUBLIC_ADDRESSES[1].address)
            assert.strictEqual(family, 6)
        })
        assert.strictEqual(lookups, 1)
    })

    it('rejects mixed public/private DNS responses and revalidates every hop', async function () {
        let lookups = 0
        const transport = mockTransport([{ statusCode: 302, location: '/next' }])
        const result = await resolver.resolveUrl(INITIAL, {
            ...transport.options,
            lookup: async () => ++lookups === 1 ? PUBLIC_ADDRESSES : [...PUBLIC_ADDRESSES, { address: '10.0.0.1', family: 4 }]
        })
        assert.strictEqual(result, 'https://bili2233.cn/next')
        assert.strictEqual(lookups, 2)
        assert.strictEqual(transport.calls.length, 1)
    })

    it('rejects every private/reserved family in DNS answers before requesting', async function () {
        for (const [index, address] of unsafeAddresses.entries()) {
            const url = `https://target${index}.example/path`
            assert.strictEqual(await resolver.resolveUrl(url, {
                lookup: async () => [...PUBLIC_ADDRESSES, { address, family: address.includes(':') ? 6 : 4 }],
                httpsRequest: () => assert.fail(`Unsafe DNS address requested: ${address}`)
            }), url)
        }
    })

    it('blocks unsafe redirects before invoking the stop predicate', async function () {
        const transport = mockTransport([{ statusCode: 302, location: 'http://127.0.0.1/secret' }])
        assert.strictEqual(await resolver.resolveUrl(INITIAL, {
            ...transport.options,
            stopPredicate: () => assert.fail('Unsafe destination reached stop predicate')
        }), INITIAL)
        assert.strictEqual(transport.calls.length, 1)
    })

    it('stops redirect loops and obeys maxHops', async function () {
        const transport = mockTransport([{ statusCode: 302, location: '/next' }, { statusCode: 302, location: INITIAL }])
        assert.strictEqual(await resolver.resolveUrl(INITIAL, transport.options), 'https://bili2233.cn/next')
        assert.strictEqual(transport.calls.length, 2)
        resolver.__resetCachesForTests()
        const limited = mockTransport([{ statusCode: 302, location: '/next' }])
        assert.strictEqual(await resolver.resolveUrl(INITIAL, { ...limited.options, maxHops: 1 }), 'https://bili2233.cn/next')
        assert.strictEqual(limited.calls.length, 1)
    })

    it('keeps the last allowed URL when a redirect leaves allowedHosts', async function () {
        const transport = mockTransport([{ statusCode: 302, location: 'https://evil.example/next' }])
        assert.strictEqual(await resolver.resolveUrl(INITIAL, {
            ...transport.options, allowedHosts: new Set(['bili2233.cn'])
        }), INITIAL)
        assert.strictEqual(transport.calls.length, 1)
    })

    it('keeps cache policies separate when callers use different stopping rules', async function () {
        const transport = mockTransport(call => call.url === INITIAL
            ? { statusCode: 302, location: '/middle' }
            : { statusCode: 302, location: LANDING })
        assert.strictEqual(await resolver.resolveUrl(INITIAL, { ...transport.options, stopPredicate: () => true }), 'https://bili2233.cn/middle')
        assert.strictEqual(await resolver.resolveUrl(INITIAL, { ...transport.options, stopPredicate: url => url === LANDING }), LANDING)
        assert.strictEqual(transport.calls.length, 3)
    })

    for (const [positive, ttlMinutes] of [[true, 30], [false, 15]]) {
        it(`expires the ${positive ? 'positive' : 'negative'} cache after ${ttlMinutes} minutes`, async function () {
            const now = Date.now
            let clock = now()
            Date.now = () => clock
            const transport = mockTransport(() => positive ? { statusCode: 302, location: LANDING } : { statusCode: 200 })
            const options = { ...transport.options, stopPredicate: () => true }
            try {
                const first = await resolver.resolveUrl(INITIAL, options)
                clock += ttlMinutes * 60 * 1000 - 1
                assert.strictEqual(await resolver.resolveUrl(INITIAL, options), first)
                assert.strictEqual(transport.calls.length, 1)
                clock += 2
                await resolver.resolveUrl(INITIAL, options)
                assert.strictEqual(transport.calls.length, 2)
            } finally {
                Date.now = now
            }
        })
    }

    for (const failure of ['request timeout', 'network error', 'DNS timeout', 'DNS error']) {
        for (const failingHop of [1, 2]) {
            it(`retries after a ${failure} on hop ${failingHop} and caches only the recovered landing`, async function () {
                const middleUrl = 'https://redirect.example/next'
                const failingUrl = failingHop === 1 ? INITIAL : middleUrl
                const failingHost = new URL(failingUrl).hostname
                let recovered = false
                let initialLookups = 0
                const transport = mockTransport(call => {
                    if (!recovered && call.url === failingUrl) {
                        if (failure === 'request timeout') return { hang: true }
                        if (failure === 'network error') return { error: new Error('Connection reset') }
                    }
                    return { statusCode: 302, location: call.url === INITIAL ? middleUrl : LANDING }
                })
                const options = {
                    ...transport.options,
                    lookup: async hostname => {
                        if (hostname === new URL(INITIAL).hostname) initialLookups++
                        if (!recovered && hostname === failingHost) {
                            if (failure === 'DNS timeout') return new Promise(() => {})
                            if (failure === 'DNS error') {
                                throw Object.assign(new Error('DNS lookup failed'), { code: 'EAI_AGAIN' })
                            }
                        }
                        return PUBLIC_ADDRESSES
                    },
                    stopPredicate: url => url === LANDING,
                    hopTimeoutMs: 20,
                    timeoutMs: 500
                }

                assert.strictEqual(await resolver.resolveUrl(INITIAL, options), failingUrl)
                assert.ok(transport.calls.every(call => call.destroyed))
                recovered = true
                assert.strictEqual(await resolver.resolveUrl(INITIAL, options), LANDING)
                assert.strictEqual(initialLookups, 2)
                const completedCalls = transport.calls.length
                assert.strictEqual(await resolver.resolveUrl(INITIAL, options), LANDING)
                assert.strictEqual(transport.calls.length, completedCalls)
            })
        }
    }

    it('caches a completed non-transient 404 response', async function () {
        const transport = mockTransport([{ statusCode: 404 }])
        assert.strictEqual(await resolver.resolveUrl(INITIAL, transport.options), INITIAL)
        assert.strictEqual(await resolver.resolveUrl(INITIAL, transport.options), INITIAL)
        assert.strictEqual(transport.calls.length, 1)
    })

    it('does not suppress a domain after transient failures', async function () {
        let recovered = false
        const transport = mockTransport(() => recovered
            ? { statusCode: 302, location: LANDING }
            : { error: new Error('Connection reset') })
        const options = { ...transport.options, stopPredicate: url => url === LANDING }
        for (let index = 0; index < 3; index++) {
            await resolver.resolveUrl(`https://unknown.example/${index}`, options)
        }
        assert.strictEqual(resolver.shouldProbeUrl('https://unknown.example/recovered'), true)
        recovered = true
        assert.strictEqual(await resolver.resolveUrl('https://unknown.example/recovered', options), LANDING)
        assert.strictEqual(transport.calls.length, 4)
    })

    it('shares one in-flight probe between concurrent callers', async function () {
        const transport = mockTransport([{ statusCode: 200, delay: 10 }])
        const promises = Array.from({ length: 6 }, () => resolver.resolveUrl(INITIAL, transport.options))
        assert.ok(promises.every(promise => promise === promises[0]))
        const results = await Promise.all(promises)
        assert.ok(results.every(url => url === INITIAL))
        assert.strictEqual(transport.calls.length, 1)
    })

    it('does not reuse unrestricted cached redirects for a restricted host policy', async function () {
        const transport = mockTransport(() => ({ statusCode: 302, location: LANDING }))
        await resolver.resolveUrl(INITIAL, { ...transport.options, stopPredicate: () => true })
        assert.strictEqual(await resolver.resolveUrl(INITIAL, { ...transport.options, allowedHosts: new Set(['bili2233.cn']) }), INITIAL)
        assert.strictEqual(transport.calls.length, 2)
    })

    it('suppresses a domain after three consecutive 2xx no-redirect probes for six hours', async function () {
        const now = Date.now
        let clock = now()
        Date.now = () => clock
        const transport = mockTransport(() => ({ statusCode: 200 }))
        try {
            for (let index = 0; index < 3; index++) await resolver.resolveUrl(`https://unknown.example/${index}`, transport.options)
            assert.strictEqual(resolver.shouldProbeUrl('https://unknown.example/fourth'), false)
            await resolver.resolveUrl('https://unknown.example/fourth', transport.options)
            assert.strictEqual(transport.calls.length, 3)
            for (let index = 0; index < 4; index++) await resolver.resolveUrl(`https://b23.tv/${index}`, transport.options)
            assert.strictEqual(resolver.shouldProbeUrl('https://b23.tv/next'), true)
            clock += 6 * 60 * 60 * 1000 + 1
            assert.strictEqual(resolver.shouldProbeUrl('https://unknown.example/new'), true)
        } finally {
            Date.now = now
        }
    })

    it('resets the consecutive no-redirect count after a failed request', async function () {
        const transport = mockTransport(call => call.url.endsWith('/error') ? { error: new Error('offline') } : { statusCode: 200 })
        for (const suffix of ['one', 'two', 'error', 'three']) await resolver.resolveUrl(`https://unknown.example/${suffix}`, transport.options)
        assert.strictEqual(resolver.shouldProbeUrl('https://unknown.example/four'), true)
    })

    it('keeps the URL cache bounded at 1000 entries with least-recently-used eviction', async function () {
        const transport = mockTransport(() => ({ statusCode: 200 }))
        for (let index = 0; index < 1000; index++) {
            await resolver.resolveUrl(`https://b23.tv/${index}`, transport.options)
        }
        await resolver.resolveUrl('https://b23.tv/0', transport.options)
        assert.strictEqual(transport.calls.length, 1000)
        await resolver.resolveUrl('https://b23.tv/1000', transport.options)
        await resolver.resolveUrl('https://b23.tv/0', transport.options)
        assert.strictEqual(transport.calls.length, 1001)
        await resolver.resolveUrl('https://b23.tv/1', transport.options)
        assert.strictEqual(transport.calls.length, 1002)
    })

    it('bounds the domain cache at 500 entries and lets all mode bypass suppression', async function () {
        const transport = mockTransport(() => ({ statusCode: 200 }))
        for (let index = 0; index < 3; index++) await resolver.resolveUrl(`https://old.example/${index}`, transport.options)
        assert.strictEqual(resolver.shouldProbeUrl('https://old.example/next'), false)
        assert.strictEqual(resolver.shouldProbeUrl('https://old.example/next', { probeMode: 'all' }), true)
        await resolver.resolveUrl('https://old.example/next', { ...transport.options, probeMode: 'all' })
        assert.strictEqual(transport.calls.length, 4)
        for (let index = 0; index < 500; index++) await resolver.resolveUrl(`https://host${index}.example/path`, transport.options)
        assert.strictEqual(resolver.shouldProbeUrl('https://old.example/next'), true)
    })

    it('bounds DNS and request timeouts and destroys timed-out requests', async function () {
        const started = Date.now()
        await resolver.resolveUrl(INITIAL, { lookup: () => new Promise(() => {}), timeoutMs: 25 })
        assert.ok(Date.now() - started < 500)
        resolver.__resetCachesForTests()
        const transport = mockTransport([{ hang: true }])
        await resolver.resolveUrl(INITIAL, { ...transport.options, timeoutMs: 500, hopTimeoutMs: 20 })
        assert.strictEqual(transport.calls[0].destroyed, true)
    })

    it('applies one total budget across multiple redirect hops', async function () {
        const transport = mockTransport(call => ({ statusCode: 302, location: `/hop${transport.calls.length}`, delay: 20 }))
        const started = Date.now()
        await resolver.resolveUrl(INITIAL, { ...transport.options, maxHops: 10, timeoutMs: 35 })
        assert.ok(Date.now() - started < 300)
        assert.strictEqual(transport.calls.length, 2)
        assert.ok(transport.calls.every(call => call.destroyed))
    })

    it('lets a deduplicated caller obey its own shorter total budget', async function () {
        const transport = mockTransport([{ statusCode: 302, location: LANDING, delay: 60 }])
        const options = { ...transport.options, stopPredicate: () => true }
        const original = resolver.resolveUrl(INITIAL, options)
        assert.strictEqual(await resolver.resolveUrl(INITIAL, { ...options, timeoutMs: 10 }), INITIAL)
        assert.strictEqual(await original, LANDING)
        assert.strictEqual(transport.calls.length, 1)
    })

    it('extracts URLs and protocol-less short links without trailing punctuation or hostname substrings', function () {
        assert.deepStrictEqual(resolver.extractCandidateUrls('看（bili2233.cn/pj4kOE4），https://b23.tv/abc! [链接](https://t.cn/xyz)。 evilb23.tv/no https://example.com/a?b=1&c=2；'), [
            INITIAL, 'https://b23.tv/abc', 'https://t.cn/xyz', 'https://example.com/a?b=1&c=2'
        ])
    })

    it('implements smart/all/whitelist filtering and exact ignored-domain boundaries', function () {
        for (const host of ['b23.tv', 'bili2233.cn', 'v.douyin.com', 'jx.douyin.com', 'xhslink.com', 'xhslink.cn']) {
            assert.strictEqual(resolver.shouldProbeUrl(`https://${host}/abc`, { probeMode: 'whitelist' }), true)
        }
        for (const host of ['t.cn', 'dwz.cn', 'url.cn', 'bit.ly', 'tinyurl.com']) {
            assert.strictEqual(resolver.shouldProbeUrl(`https://${host}/abc`), true)
            assert.strictEqual(resolver.shouldProbeUrl(`https://${host}/abc`, { probeMode: 'whitelist' }), false)
        }
        for (const suffix of ['', '/', '/image.PNG', '/file.pdf', '/main.js', '/file.%7Aip']) {
            assert.strictEqual(resolver.shouldProbeUrl(`https://example.com${suffix}`), false)
            assert.strictEqual(resolver.shouldProbeUrl(`https://example.com${suffix}`, { probeMode: 'all' }), false)
        }
        assert.strictEqual(resolver.shouldProbeUrl('https://b23.tv/image.png', { probeMode: 'all' }), false)
        assert.strictEqual(resolver.shouldProbeUrl(`https://example.com/a?${'q'.repeat(128)}`), true)
        for (const suffix of ['/one/two/three', `/${'a'.repeat(41)}`, '/index.html', '/index.htm', '/index.php', '/index.aspx', '/index.jsp', `/a?${'q'.repeat(129)}`]) {
            assert.strictEqual(resolver.shouldProbeUrl(`https://example.com${suffix}`), false)
            assert.strictEqual(resolver.shouldProbeUrl(`https://example.com${suffix}`, { probeMode: 'all' }), true)
        }
        assert.strictEqual(resolver.shouldProbeUrl('https://example.com/one/two?x=1'), true)
        assert.strictEqual(resolver.shouldProbeUrl('https://sub.example.com/path', { ignoredDomains: ['example.com'] }), false)
        assert.strictEqual(resolver.shouldProbeUrl('https://badexample.com/path', { ignoredDomains: ['example.com'] }), true)
        assert.strictEqual(resolver.shouldProbeUrl('https://b23.tv/path', { ignoredDomains: ['b23.tv'] }), false)
    })

    it('emits scoped probe events without exposing query secrets', async function () {
        const messages = []
        const off = logger.onLog(entry => messages.push(entry.message))
        const transport = mockTransport([{ statusCode: 200 }])
        try {
            await resolver.resolveUrl(`${INITIAL}?secret=probe-query-marker`, { ...transport.options, scope: 'resolver-test' })
            await resolver.resolveUrl(`${INITIAL}?secret=probe-query-marker`, { ...transport.options, scope: 'resolver-test' })
            await resolver.resolveUrl('http://127.0.0.1/secret', { scope: 'resolver-test' })
            assert.ok(messages.some(message => message.includes('probe-start') && message.includes('resolver-test')))
            assert.ok(messages.some(message => message.includes('probe-miss')))
            assert.ok(messages.some(message => message.includes('probe-cache-hit')))
            assert.ok(messages.some(message => message.includes('probe-blocked-ssrf')))
            assert.ok(messages.every(message => !message.includes('probe-query-marker')))
        } finally {
            off()
        }
    })
})

describe('prepareIncomingMessageLinks redirect integration', function () {
    const originals = { lookup: dns.promises.lookup, http: http.request, https: https.request }
    let previousConfig
    let transport
    beforeEach(function () {
        resolver.__resetCachesForTests()
        const state = config.__getMutableCompatStateForTests()
        previousConfig = { linkResolver: state.linkResolver, groupConfigs: state.groupConfigs, externalParsers: state.externalParsers }
        state.linkResolver = { probeUnknownUrls: true, probeMode: 'smart', maxUrlsPerMessage: 3, maxHops: 5, timeoutMs: 3000, ignoredDomains: [] }
        state.groupConfigs = { '10001': {} }
        state.externalParsers = { douyin: { enabled: false }, xiaohongshu: { enabled: false } }
        transport = mockTransport(call => ({ statusCode: 302, location: call.url.includes('second') ? 'https://www.bilibili.com/video/BV1ZHiyBkExG' : LANDING }))
        dns.promises.lookup = async () => PUBLIC_ADDRESSES
        http.request = transport.request
        https.request = transport.request
    })
    afterEach(function () {
        Object.assign(config.__getMutableCompatStateForTests(), previousConfig)
        dns.promises.lookup = originals.lookup
        http.request = originals.http
        https.request = originals.https
        resolver.__resetCachesForTests()
    })

    it('expands multiple links while leaving locally recognized long links out of network probes', async function () {
        const result = await linkService.prepareIncomingMessageLinks({ rawMessage: `${INITIAL} https://t.cn/second ${LANDING}`, groupId: '10001' })
        assert.deepStrictEqual(result.descriptors.map(descriptor => descriptor.id), ['BV1Da1uz3Eh9', 'BV1ZHiyBkExG'])
        assert.strictEqual(transport.calls.length, 2)
        assert.ok(result.rawMessage.includes('https://www.bilibili.com/video/BV1ZHiyBkExG'))
    })

    it('extracts a bili2233 URL from a JSON card and strips CQ and Markdown wrappers', async function () {
        const result = await linkService.prepareIncomingMessageLinks({
            rawMessage: '[CQ:json,data=ignored] [其他](https://example.com/)',
            messageSegments: [{ type: 'json', data: { data: JSON.stringify({ meta: { detail_1: { qqdocurl: INITIAL } } }) } }],
            groupId: '10001'
        })
        assert.strictEqual(result.descriptors[0].id, 'BV1Da1uz3Eh9')
        assert.ok(!result.safeRawMessage.includes('[CQ:'))
        assert.ok(!result.safeRawMessage.includes('[其他]'))
        assert.strictEqual(transport.calls.length, 1)
    })

    it('does not consume a neighbouring short link when both URLs share a text token', async function () {
        const result = await linkService.prepareIncomingMessageLinks({ rawMessage: `${LANDING}，${INITIAL}`, groupId: '10001' })
        assert.strictEqual(transport.calls.length, 1)
        assert.strictEqual(transport.calls[0].url, INITIAL)
        assert.strictEqual(result.descriptors.length, 1)
    })

    for (const shortUrl of [
        'https://b23.tv/abc123',
        'https://bili2233.cn/abc123',
        'https://unknown.example/abc123'
    ]) {
        it(`probes ${shortUrl} even when its query contains a recognized video`, async function () {
            const url = `${shortUrl}?refer=https://www.bilibili.com/video/BV1ZHiyBkExG`
            const result = await linkService.prepareIncomingMessageLinks({ rawMessage: url, groupId: '10001' })
            assert.deepStrictEqual(transport.calls.map(call => call.url), [url])
            assert.ok(result.descriptors.some(descriptor => descriptor.id === 'BV1Da1uz3Eh9'))
        })
    }

    it('still expands a known short link whose path resembles a video ID', async function () {
        const url = 'https://b23.tv/BV1ZHiyBkExG'
        const result = await linkService.prepareIncomingMessageLinks({ rawMessage: url, groupId: '10001' })
        assert.deepStrictEqual(transport.calls.map(call => call.url), [url])
        assert.ok(result.descriptors.some(descriptor => descriptor.id === 'BV1Da1uz3Eh9'))
    })

    it('keeps structured query-based URLs and handler-managed short links out of probes', async function () {
        const urls = [
            'https://m.bilibili.com/topic-detail?topic_id=123',
            'https://v.douyin.com/abc123?refer=https://www.bilibili.com/video/BV1ZHiyBkExG',
            'https://xhslink.com/a/abc123?refer=https://www.bilibili.com/video/BV1ZHiyBkExG'
        ]
        config.__getMutableCompatStateForTests().externalParsers = {
            douyin: { enabled: true }, xiaohongshu: { enabled: true }
        }
        const result = await linkService.prepareIncomingMessageLinks({ rawMessage: urls.join(' '), groupId: '10001' })
        assert.strictEqual(transport.calls.length, 0)
        for (const type of ['topic', 'douyin_short', 'xhs_short']) {
            assert.ok(result.descriptors.some(descriptor => descriptor.type === type))
        }
    })

    for (const queryString of ['', '?xsec_token=', '?xsec_source=pc_share']) {
        it(`prefers a signed expanded Xiaohongshu note over the existing query ${JSON.stringify(queryString)}`, async function () {
            const noteUrl = 'https://www.xiaohongshu.com/explore/64a1b2c3d4e5f67890abcdef'
            const signedUrl = `${noteUrl}?xsec_source=pc_share&xsec_token=regression-token`
            const shortUrl = 'https://t.cn/signed-note'
            const external = mockTransport(() => ({ statusCode: 302, location: signedUrl }))
            https.request = external.request
            config.__getMutableCompatStateForTests().externalParsers.xiaohongshu.enabled = true

            const result = await linkService.prepareIncomingMessageLinks({
                rawMessage: `${noteUrl}${queryString} ${shortUrl}`,
                groupId: '10001'
            })

            const notes = result.descriptors.filter(descriptor => descriptor.type === 'xhs_note')
            assert.strictEqual(notes.length, 1)
            assert.strictEqual(notes[0].meta.queryString, '?xsec_source=pc_share&xsec_token=regression-token')
            assert.strictEqual(notes[0].sourceToken, signedUrl)
            assert.deepStrictEqual(external.calls.map(call => call.url), [shortUrl])
        })
    }

    it('does not replace an existing signed Xiaohongshu note with an unsigned expansion', async function () {
        const noteUrl = 'https://www.xiaohongshu.com/explore/64a1b2c3d4e5f67890abcdef'
        const signedUrl = `${noteUrl}?xsec_token=existing-token`
        const external = mockTransport(() => ({ statusCode: 302, location: noteUrl }))
        https.request = external.request
        config.__getMutableCompatStateForTests().externalParsers.xiaohongshu.enabled = true

        const result = await linkService.prepareIncomingMessageLinks({
            rawMessage: `${signedUrl} https://t.cn/unsigned-note`,
            groupId: '10001'
        })

        const notes = result.descriptors.filter(descriptor => descriptor.type === 'xhs_note')
        assert.strictEqual(notes.length, 1)
        assert.strictEqual(notes[0].meta.queryString, '?xsec_token=existing-token')
        assert.strictEqual(notes[0].sourceToken, signedUrl)
        assert.strictEqual(external.calls.length, 1)
    })

    it('merges resolved descriptors even when appended URLs exceed the local extractor length limit', async function () {
        const result = await linkService.prepareIncomingMessageLinks({ rawMessage: `${'text '.repeat(2000)}${INITIAL}`, groupId: '10001' })
        assert.strictEqual(result.descriptors.length, 1)
        assert.strictEqual(result.descriptors[0].id, 'BV1Da1uz3Eh9')
        assert.ok(result.rawMessage.endsWith(LANDING))
    })

    it('ignores unknown non-target redirects silently', async function () {
        const nonTarget = mockTransport(call => call.url.includes('unknown.example')
            ? { statusCode: 302, location: 'https://news.example/story' }
            : { statusCode: 200 })
        https.request = nonTarget.request
        const result = await linkService.prepareIncomingMessageLinks({ rawMessage: 'https://unknown.example/abc', groupId: '10001' })
        assert.deepStrictEqual(result.descriptors, [])
        assert.strictEqual(result.rawMessage, 'https://unknown.example/abc')
        assert.strictEqual(nonTarget.calls.length, 2)
    })

    it('uses local parsing without network probes when probing is disabled', async function () {
        config.__getMutableCompatStateForTests().linkResolver.probeUnknownUrls = false
        const result = await linkService.prepareIncomingMessageLinks({ rawMessage: `${INITIAL} ${LANDING}`, groupId: '10001' })
        assert.strictEqual(result.descriptors.length, 1)
        assert.strictEqual(transport.calls.length, 0)
    })

    it('caps candidate count and keeps preview-lab expandShortLinks compatible', async function () {
        const result = await linkService.expandShortLinks(`${INITIAL} https://t.cn/second https://t.cn/third`, { maxUrlsPerMessage: 2 })
        assert.ok(result.includes(LANDING))
        assert.ok(result.includes('https://www.bilibili.com/video/BV1ZHiyBkExG'))
        assert.strictEqual(transport.calls.length, 2)
    })

    it('limits concurrent requests to three and shares a message-wide timeout', async function () {
        let active = 0
        let maximumActive = 0
        const delayed = mockTransport(() => {
            active++
            maximumActive = Math.max(maximumActive, active)
            setTimeout(() => active--, 20)
            return { statusCode: 302, location: LANDING, delay: 20 }
        })
        https.request = delayed.request
        await linkService.expandShortLinks(Array.from({ length: 7 }, (_, index) => `https://t.cn/item${index}`).join(' '), { maxUrlsPerMessage: 7 })
        assert.strictEqual(delayed.calls.length, 7)
        assert.strictEqual(maximumActive, 3)
        resolver.__resetCachesForTests()
        const hanging = mockTransport(() => ({ hang: true }))
        https.request = hanging.request
        const started = Date.now()
        await linkService.expandShortLinks(Array.from({ length: 7 }, (_, index) => `https://t.cn/hang${index}`).join(' '), { maxUrlsPerMessage: 7, timeoutMs: 30 })
        assert.ok(Date.now() - started < 300)
        assert.strictEqual(hanging.calls.length, 3)
        assert.ok(hanging.calls.every(call => call.destroyed))
    })

    for (const [platform, groupKey, landing, type] of [
        ['douyin', 'douyinEnabled', 'https://www.douyin.com/video/7521023890996514083', 'douyin_video'],
        ['xiaohongshu', 'xiaohongshuEnabled', 'https://www.xiaohongshu.com/explore/64a1b2c3d4e5f67890abcdef?xsec_token=token', 'xhs_note']
    ]) {
        it(`filters disabled ${platform} landings and respects the group override on cache hits`, async function () {
            const external = mockTransport(() => ({ statusCode: 302, location: landing }))
            https.request = external.request
            const disabled = await linkService.prepareIncomingMessageLinks({ rawMessage: INITIAL, groupId: '10001' })
            assert.deepStrictEqual(disabled.descriptors, [])
            assert.strictEqual(disabled.rawMessage, INITIAL)
            config.__getMutableCompatStateForTests().groupConfigs['10001'][groupKey] = true
            const enabled = await linkService.prepareIncomingMessageLinks({ rawMessage: INITIAL, groupId: '10001' })
            assert.strictEqual(enabled.descriptors[0].type, type)
            assert.strictEqual(external.calls.length, 1)
            config.__getMutableCompatStateForTests().externalParsers[platform].enabled = true
            config.__getMutableCompatStateForTests().groupConfigs['10001'][groupKey] = false
            const overridden = await linkService.prepareIncomingMessageLinks({ rawMessage: landing, groupId: '10001' })
            assert.deepStrictEqual(overridden.descriptors, [])
        })
    }

    it('deduplicates recognized Xiaohongshu URLs with escaped query separators without probing', async function () {
        config.__getMutableCompatStateForTests().externalParsers.xiaohongshu.enabled = true
        const raw = 'https://www.xiaohongshu.com/explore/64a1b2c3d4e5f67890abcdef?xsec_source=pc_share\\&xsec_token=abc'
        const result = await linkService.prepareIncomingMessageLinks({ rawMessage: raw, groupId: '10001' })
        assert.strictEqual(transport.calls.length, 0)
        assert.strictEqual(result.descriptors.length, 1)
        assert.strictEqual(result.descriptors[0].type, 'xhs_note')
    })

    it('normalizes trailing-dot fast hostnames consistently in resolver and logs', async function () {
        const messages = []
        const off = logger.onLog(entry => messages.push(entry.message))
        const noRedirect = mockTransport(() => ({ statusCode: 200 }))
        try {
            for (let index = 0; index < 4; index++) {
                await resolver.resolveUrl(`https://b23.tv./path${index}`, { ...noRedirect.options, scope: 'dot-test' })
            }
            assert.strictEqual(noRedirect.calls.length, 4)
            assert.ok(messages.some(message => message.includes('probe-start') && message.includes('hostname=b23.tv') && !message.includes('hostname=b23.tv.')))
        } finally {
            off()
        }
    })

    it('does not emit extra groupId=null extract logs during probe candidate filtering and stop checks', async function () {
        const extractLogs = []
        const off = logger.onLog(entry => {
            if (entry.channel === 'LINK' && entry.message.includes(' extract ')) extractLogs.push(entry.message)
        })
        try {
            await linkService.prepareIncomingMessageLinks({
                rawMessage: INITIAL,
                groupId: '10001',
                traceContext: { scope: 'msg:noise-test' }
            })
            assert.ok(extractLogs.length > 0)
            assert.ok(extractLogs.every(message => message.includes('groupId=10001') && message.includes('msg:noise-test')))
        } finally {
            off()
        }
    })

    it('expands short links in /订阅番剧 command before matching season_id', async function () {
        const subscriptionCommand = require('../../../src/commands/subscription')
        const subscriptionService = require('../../../src/services/subscriptionService')
        const origAdd = subscriptionService.addBangumiSubscription
        const origSend = subscriptionCommand.sendGroupMessage
        const origIsAdmin = config.isGroupAdmin
        const sent = []
        let subscribedSeasonId = null
        const bangumiTransport = mockTransport(() => ({
            statusCode: 302,
            location: 'https://www.bilibili.com/bangumi/play/ss12548'
        }))
        https.request = bangumiTransport.request
        config.isGroupAdmin = () => true
        subscriptionService.addBangumiSubscription = async (seasonId) => {
            subscribedSeasonId = seasonId
            return '测试番剧'
        }
        subscriptionCommand.sendGroupMessage = (_ws, _groupId, chain) => {
            sent.push(chain)
        }
        try {
            const handled = await subscriptionCommand.handle({
                ws: {},
                groupId: '10001',
                userId: '1',
                rawMessage: '/订阅番剧 https://b23.tv/ss12548'
            })
            assert.strictEqual(handled, true)
            for (let index = 0; index < 20 && sent.length === 0; index++) {
                await new Promise(resolve => setTimeout(resolve, 10))
            }
            assert.strictEqual(subscribedSeasonId, '12548')
            assert.strictEqual(bangumiTransport.calls.length, 1)
            assert.ok(sent[0][0].data.text.includes('成功订阅番剧 测试番剧'))
        } finally {
            subscriptionService.addBangumiSubscription = origAdd
            subscriptionCommand.sendGroupMessage = origSend
            config.isGroupAdmin = origIsAdmin
        }
    })
})
