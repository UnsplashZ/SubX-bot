#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { on, once } = require('node:events')
const http = require('node:http')
const { mock } = require('node:test')
const jwt = require('jsonwebtoken')
const WebSocket = require('ws')
const dashboard = require('../../../src/dashboard/server')
const config = require('../../../src/config')
const logger = require('../../../src/utils/logger')
const { logBuffer } = require('../../../src/dashboard/logBuffer')

const filters = 'level=warn&channels=RPC,PY&keyword=needle'

function emitBatch() {
    for (const [level, channel, action] of [
        ['warn', 'RPC', 'needle-first'],
        ['info', 'RPC', 'needle-low'],
        ['warn', 'HTTP', 'needle-channel'],
        ['warn', 'RPC', 'other-keyword'],
        ['error', 'PY', 'needle-last']
    ]) {
        logger.logEvent(level, channel, 'req:fixture', action)
    }
}

async function run() {
    const secret = randomUUID()
    mock.getter(config, 'jwtSecret', () => secret)
    const token = jwt.sign({ role: 'admin' }, secret, { expiresIn: '1h' })
    // start(0) binds an ephemeral port, but the status API reports the requested port.
    const createServer = mock.method(http, 'createServer')
    let ws
    try {
        await dashboard.start(0)
        const { port } = createServer.mock.calls[0].result.address()
        const host = `127.0.0.1:${port}`
        logBuffer.clear()
        logger.logEvent('warn', 'RPC', 'req:fixture', 'needle-before-limit')
        emitBatch()

        const response = await fetch(`http://${host}/api/logs/recent?${filters}&limit=2`, {
            headers: { Authorization: `Bearer ${token}` }
        })
        assert.equal(response.status, 200)
        const { logs } = await response.json()
        const expected = [['RPC', 'needle-first'], ['PY', 'needle-last']]
        assert.deepEqual(logs.map(({ channel, action }) => [channel, action]), expected)

        ws = new WebSocket(`ws://${host}/ws/logs?${filters}&token=${token}`)
        await once(ws, 'open', { signal: AbortSignal.timeout(3000) })
        const messages = on(ws, 'message', { signal: AbortSignal.timeout(3000) })
        emitBatch()
        const received = []
        for await (const [payload] of messages) {
            const { channel, action } = JSON.parse(payload)
            received.push([channel, action])
            // WebSocket preserves send order. This match follows every negative control.
            if (action === 'needle-last') break
        }
        assert.deepEqual(received, expected)
    } finally {
        ws?.terminate()
        await dashboard.stop()
        logBuffer.clear()
        mock.reset()
    }
}

run().then(() => {
    console.log('PASS dashboard-logs-api')
    process.exit(0)
}).catch((error) => {
    console.error(error)
    process.exit(1)
})
