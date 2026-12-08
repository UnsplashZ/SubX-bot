'use strict'

const assert = require('node:assert/strict')
const { mock } = require('node:test')
const config = require('../../../src/config')
const subscriptions = require('../../../src/services/subscriptionService')
const { useGroupApi } = require('../../tools/dashboard-group-api')

describe('Dashboard API @all routes', () => {
    const api = useGroupApi()
    const targets = '/api/groups/1000/atall-targets'
    const settings = '/api/groups/1000/config'
    const postConfig = (body) => api.admin.post(settings).send(body)

    beforeEach(() => {
        global.bot.groupList.set('1000', { group_name: 'Test Group' })
        let generation = 1
        mock.method(config, 'getSnapshot', () => ({ groupConfigs: structuredClone(api.groupConfigs) }))
        mock.method(config, 'patch', async (operations, { expectedGeneration }) => {
            assert.equal(expectedGeneration, generation)
            const [{ value }] = operations
            assert.deepEqual(operations, [{ op: 'set', path: ['groupConfigs', '1000'], value }])
            api.groupConfigs['1000'] = value
            return { documentGeneration: ++generation }
        })
    })

    it('requires authentication for reading targets and writing group settings', async () => {
        await api.anonymous.get(targets).expect(401)
        await api.anonymous.post(settings).send({ expectedGeneration: 1 }).expect(401)
    })

    it('deduplicates UIDs, merges following tags and marks sync group matches', async () => {
        api.groupConfigs['1000'] = { cookieSyncGroupNames: ['游戏', '科技'] }
        mock.method(subscriptions, 'getSubscriptionsByGroup', async () => ({ users: [
            { uid: '10', name: 'Manual10' }, { uid: 10, name: 'Duplicate' }, { uid: 'bad_uid' }
        ] }))
        mock.method(subscriptions, 'getFollowingsForGroup', async () => [
            { mid: '20', uname: 'Cookie20', biliGroups: ['娱乐'] },
            { uid: 21, name: 'Cookie21', biliGroups: ['其他'] },
            { id: '20', name: 'Duplicate', biliGroups: ['科技'] },
            { uid: 'abc', biliGroups: ['科技'] }
        ])

        const { body } = await api.admin.get(targets).expect(200)
        assert.deepEqual(body, {
            syncGroupNames: ['游戏', '科技'], manualUsers: [{ uid: '10', name: 'Manual10' }],
            cookieUsers: [
                { uid: '20', name: 'Cookie20', biliGroups: ['娱乐', '科技'], matchedSyncGroup: true },
                { uid: '21', name: 'Cookie21', biliGroups: ['其他'], matchedSyncGroup: false }
            ]
        })
    })

    it('normalizes subscriptionAtAllRules', async () => {
        const { body } = await postConfig({
            expectedGeneration: 1,
            subscriptionAtAllRules: {
                sources: { manual: false }, categories: { video: false, unknown: false },
                manualDisabledIds: ['123', 123, 'bad', ' 456 '], cookieSyncDisabledIds: [null, '789', 'oops']
            }
        }).expect(200)
        const rules = body.config.subscriptionAtAllRules
        assert.deepEqual(rules.sources, { manual: false, cookieSync: true })
        assert.equal(rules.categories.video, false)
        assert.equal(rules.categories.live, true)
        assert.equal(Object.hasOwn(rules.categories, 'unknown'), false)
        assert.deepEqual(rules.manualDisabledIds, ['123', '456'])
        assert.deepEqual(rules.cookieSyncDisabledIds, ['789'])
    })

    it('requires expectedGeneration', async () => {
        const { body } = await postConfig({ showId: false }).expect(400)
        assert.equal(body.code, 'CONFIG_EXPECTED_GENERATION_REQUIRED')
    })

    it('accepts external parser flags and rejects unknown or mistyped fields', async () => {
        const flags = { douyinEnabled: true, douyinDownloadEnabled: false, xiaohongshuEnabled: true }
        const { body } = await postConfig({ expectedGeneration: 1, ...flags }).expect(200)
        for (const [key, value] of Object.entries(flags)) assert.equal(body.config[key], value)
        const unknown = await postConfig({ expectedGeneration: 2, unsupportedField: true }).expect(400)
        assert.deepEqual(unknown.body.fields, ['unsupportedField'])
        const invalid = await postConfig({ expectedGeneration: 2, xiaohongshuEnabled: 'true' }).expect(400)
        assert.match(invalid.body.error, /xiaohongshuEnabled/)
    })
})
