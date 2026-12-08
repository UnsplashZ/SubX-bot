'use strict'

const assert = require('assert')

const subscriptionService = require('../../../src/services/subscriptionService')
const subscriptionManager = require('../../../src/services/subscription/subscriptionManager')

describe('subscriptionService cookieFollowings setter compatibility', function () {
    const originalReplace = subscriptionManager.replaceCookieFollowingsMap

    afterEach(function () {
        subscriptionManager.replaceCookieFollowingsMap = originalReplace
    })

    it('直接赋值 cookieFollowings 对象时应兼容为整体替换', function () {
        const nextFollowings = {
            acc1: [{ uid: '123', name: 'tester' }]
        }
        const calls = []
        subscriptionManager.replaceCookieFollowingsMap = async (input) => {
            calls.push(input)
        }

        subscriptionService.cookieFollowings = nextFollowings
        assert.deepStrictEqual(calls, [nextFollowings])
    })
})
