'use strict'

const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { tmpdir } = require('node:os')
const { mock } = require('node:test')
const jwt = require('jsonwebtoken')
const request = require('supertest')
const config = require('../../../src/config')
const { buildApplication } = require('../../../src/dashboard/server')
const OfficialProvider = require('../../../src/providers/qq/officialProvider')
const OfficialIdStore = require('../../../src/providers/qq/official/idStore')
const qqRuntime = require('../../../src/providers/qq/runtime')

describe('Dashboard provider status', () => {
    const api = request(buildApplication())
    const detail = '/api/qq-provider/status'
    const secret = randomUUID()
    const clientSecret = randomUUID()
    const accessToken = randomUUID()
    const group = { groupOpenId: 'group-openid', fullMessageEnabled: true }
    const provider = new OfficialProvider({
        config: {
            qqOfficialAppId: 'fixture-app', qqOfficialClientSecret: clientSecret, napcatTempPath: tmpdir()
        },
        idStore: new OfficialIdStore({ snapshot: { groups: [group] } })
    })

    before(() => {
        provider.gateway.emit('state', 'ready')
        provider.tokenManager.accessToken = accessToken
        provider.tokenManager.expiresAt = Date.now() + 600_000
        provider.recordError(new Error('rate_limited'), 'send_group')
        mock.getter(config, 'jwtSecret', () => secret)
        mock.method(qqRuntime.providerRuntimeManager, 'getCurrentProvider', () => provider)
    })
    after(() => mock.reset())

    it('serves only the provider summary publicly', async () => {
        const { body, text } = await api.get('/api/status').expect(200)
        assert.equal(body.components.qqProvider, 'ok')
        assert.deepEqual(body.qqProvider, {
            id: 'official', name: 'QQ Official', connectionState: 'ready', readyState: 1,
            resourceGeneration: 0, releaseEpoch: null
        })
        for (const value of [clientSecret, accessToken, group.groupOpenId, 'rate_limited']) {
            assert.ok(!text.includes(value))
        }
    })

    it('rejects missing and invalid bearer tokens on the detail route', async () => {
        await api.get(detail).expect(401)
        await api.get(detail).auth('invalid', { type: 'bearer' }).expect(401)
    })

    it('serves authenticated diagnostics and omits the configured credentials', async () => {
        const token = jwt.sign({ role: 'admin' }, secret, { expiresIn: '1h' })
        const { body, text } = await api.get(detail).auth(token, { type: 'bearer' }).expect(200)
        const status = body.provider
        assert.equal(status.id, 'official')
        assert.equal(status.token.configured, true)
        assert.ok(status.token.tokenTtlSeconds > 0)
        assert.deepEqual(status.idStore.groups.map(({ groupOpenId }) => groupOpenId), [group.groupOpenId])
        assert.deepEqual(status.recentErrors.map(({ source, message }) => [source, message]), [['send_group', 'rate_limited']])
        for (const value of [clientSecret, accessToken, 'clientSecret', 'access_token', 'QQBot ']) {
            assert.ok(!text.includes(value))
        }
    })
})
