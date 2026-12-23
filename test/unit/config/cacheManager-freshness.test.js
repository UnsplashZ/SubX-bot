'use strict'

const assert = require('assert')
const fs = require('fs').promises
const os = require('os')
const path = require('path')

const cacheManager = require('../../../src/utils/cacheManager')
const config = require('../../../src/config')

describe('cacheManager freshness semantics', function () {
    const originals = {
        cacheDir: cacheManager.cacheDir,
        initPromise: cacheManager.initPromise,
        dataCacheTTL: config.dataCacheTTL
    }

    let tempDir = ''

    beforeEach(async function () {
        tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cache-manager-freshness-'))
        cacheManager.cacheDir = tempDir
        cacheManager.initPromise = fs.mkdir(tempDir, { recursive: true })
        config.__getMutableCompatStateForTests().dataCacheTTL = 60
    })

    afterEach(async function () {
        cacheManager.cacheDir = originals.cacheDir
        cacheManager.initPromise = originals.initPromise
        config.__getMutableCompatStateForTests().dataCacheTTL = originals.dataCacheTTL

        if (tempDir) {
            await fs.rm(tempDir, { recursive: true, force: true })
        }
    })

    it('保留已有安全缓存键的文件名', async function () {
        for (const key of ['user:123:test', 'dynamic:123:456', 'video_BV1a-b.c']) {
            await cacheManager.set(key, { key })
            const saved = JSON.parse(await fs.readFile(path.join(tempDir, `${key}.json`), 'utf8'))
            assert.deepStrictEqual(saved.payload, { key })
            assert.deepStrictEqual(await cacheManager.get(key), { key })
        }
    })

    it('短链、路径分隔符与字面量转义序列分别读写为独立的扁平缓存文件', async function () {
        const cases = [
            ['xhs_short_o/AKDqbzy6CKy', 'xhs_short_o%2FAKDqbzy6CKy'],
            ['xhs_short_o%2FAKDqbzy6CKy', 'xhs_short_o%252FAKDqbzy6CKy'],
            ['xhs_short_a/abc?x=1', 'xhs_short_a%2Fabc%3Fx=1'],
            ['a\\b?*"<>|\0', 'a%5Cb%3F%2A%22%3C%3E%7C%00'],
            ['../a/..\\b...c', '%2E%2E%2Fa%2F%2E%2E%5Cb%2E%2E%2Ec']
        ]
        for (const [key, encoded] of cases) {
            assert.strictEqual(cacheManager._resolveCacheFilePath(key), path.join(tempDir, `${encoded}.json`))
            await cacheManager.set(key, { key })
        }
        assert.deepStrictEqual((await fs.readdir(tempDir)).sort(), cases.map(([, name]) => `${name}.json`).sort())
        for (const [key] of cases) {
            assert.deepStrictEqual(await cacheManager.get(key), { key })
        }
    })

    it('读取缓存不应延长其 TTL', async function () {
        const cacheKey = 'user:123:test'
        const filePath = path.join(tempDir, `${cacheKey}.json`)
        const staleFetchedAt = Date.now() - 120 * 1000

        await fs.writeFile(filePath, JSON.stringify({
            __cacheMeta: {
                fetchedAt: staleFetchedAt
            },
            payload: {
                status: 'success',
                data: { name: 'tester' }
            }
        }))

        const first = await cacheManager.get(cacheKey)
        assert.strictEqual(first, null)

        await fs.writeFile(filePath, JSON.stringify({
            __cacheMeta: {
                fetchedAt: Date.now() - 30 * 1000
            },
            payload: {
                status: 'success',
                data: { name: 'tester' }
            }
        }))

        const statsBefore = await fs.stat(filePath)
        const second = await cacheManager.get(cacheKey)
        const statsAfter = await fs.stat(filePath)

        assert.deepStrictEqual(second, {
            status: 'success',
            data: { name: 'tester' }
        })
        assert.strictEqual(statsAfter.mtimeMs, statsBefore.mtimeMs)
    })

    it('兼容旧格式缓存文件', async function () {
        const cacheKey = 'user:legacy:test'
        const filePath = path.join(tempDir, `${cacheKey}.json`)

        await fs.writeFile(filePath, JSON.stringify({
            status: 'success',
            data: { name: 'legacy' }
        }))

        const result = await cacheManager.get(cacheKey)
        assert.deepStrictEqual(result, {
            status: 'success',
            data: { name: 'legacy' }
        })
    })

    it('读取时的 TTL 上限淘汰没有 per-key TTL 的旧媒体缓存', async function () {
        config.__getMutableCompatStateForTests().dataCacheTTL = 3600
        const cacheKey = 'xhs_note_stale-video'
        await fs.writeFile(path.join(tempDir, `${cacheKey}.json`), JSON.stringify({
            __cacheMeta: { fetchedAt: Date.now() - 120000 },
            payload: { status: 'success', data: { video_url: 'https://example.com/expired.mp4' } }
        }))

        assert.strictEqual(await cacheManager.get(cacheKey, 60), null)
    })

    it('读取时的 TTL 上限不延长已保存的更短 TTL', async function () {
        const cacheKey = 'xhs_note_short-ttl'
        await fs.writeFile(path.join(tempDir, `${cacheKey}.json`), JSON.stringify({
            __cacheMeta: { fetchedAt: Date.now() - 30000, ttlSeconds: 10 },
            payload: { status: 'success', data: {} }
        }))

        assert.strictEqual(await cacheManager.get(cacheKey, 60), null)
    })
})
