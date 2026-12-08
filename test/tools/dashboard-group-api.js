'use strict'

const { randomUUID } = require('node:crypto')
const { mock } = require('node:test')
const jwt = require('jsonwebtoken')
const request = require('supertest')
const config = require('../../src/config')
const { buildApplication } = require('../../src/dashboard/server')

function useGroupApi() {
    const app = buildApplication()
    const secret = randomUUID()
    const token = jwt.sign({ role: 'admin' }, secret, { expiresIn: '1h' })
    const api = { anonymous: request(app), admin: request.agent(app).auth(token, { type: 'bearer' }) }
    let previousBot

    beforeEach(() => {
        previousBot = Object.getOwnPropertyDescriptor(global, 'bot')
        global.bot = { groupList: new Map() }
        api.groupConfigs = {}
        mock.getter(config, 'jwtSecret', () => secret)
        mock.getter(config, 'groupConfigs', () => api.groupConfigs)
        mock.method(config, 'getEnabledGroupsForProvider', () => [])
    })
    afterEach(() => {
        mock.reset()
        if (previousBot) Object.defineProperty(global, 'bot', previousBot)
        else delete global.bot
    })
    return api
}

module.exports = { useGroupApi }
