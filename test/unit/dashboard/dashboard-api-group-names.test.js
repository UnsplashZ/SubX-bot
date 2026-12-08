'use strict'

const assert = require('node:assert/strict')
const { useGroupApi } = require('../../tools/dashboard-group-api')

describe('Dashboard API group display names', () => {
    const api = useGroupApi()
    const first = 'DC666FC9C62249AAA0E41FF803D9DAD0'
    const second = 'FA3DBDFBE766068B55A4B0C2B0AA82CC'
    const officialGroups = [[first, first], [second, second]]

    async function listGroups(id, groups, cached = {}, fetched = {}) {
        const refreshed = []
        for (const [groupId, name] of groups) global.bot.groupList.set(groupId, { group_name: name })
        global.bot.provider = {
            id,
            resolveGroupDisplayName: (groupId) => cached[groupId],
            async refreshGroupInfo(groupId) {
                refreshed.push(groupId)
                cached[groupId] = fetched[groupId]
                return cached[groupId]
            }
        }
        const { body } = await api.admin.get('/api/groups').expect(200)
        return { refreshed: refreshed.sort(), names: body.map(({ id, name }) => [id, name]) }
    }

    it('requires authentication to list groups', async () => {
        await api.anonymous.get('/api/groups').expect(401)
    })

    it('refreshes both unknown official names', async () => {
        const result = await listGroups('official', officialGroups, {}, { [first]: '科技群', [second]: '游戏群' })
        assert.deepEqual(result, { refreshed: [first, second], names: [[first, '科技群'], [second, '游戏群']] })
    })

    it('skips a cached official name and falls back when the other refresh misses', async () => {
        const result = await listGroups('official', officialGroups, { [second]: '已知名称' })
        assert.deepEqual(result, { refreshed: [first], names: [[first, first], [second, '已知名称']] })
    })

    it('uses both numeric NapCat groupList names without refreshing', async () => {
        const groups = [['1001', '摄影群'], ['2002', '读书群']]
        const result = await listGroups('napcat', groups)
        assert.deepEqual(result, { refreshed: [], names: groups })
    })
})
