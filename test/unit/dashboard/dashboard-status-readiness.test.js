#!/usr/bin/env node
'use strict'

const assert = require('assert')
const http = require('node:http')
const { mock } = require('node:test')

const updateChecker = require('../../../src/services/subscription/updateChecker')
const dashboardServer = require('../../../src/dashboard/server')

const originalGetStatus = updateChecker.getStatus

async function run() {
    // start(0) records the requested port; read the assigned port from the real HTTP listener.
    const createServer = mock.method(http, 'createServer')
    let listener

    try {
        updateChecker.getStatus = () => ({
            running: false,
            runtime: {
                startState: 'initializing',
                startupPending: true,
                initialized: false,
                initializing: true,
                ready: false,
                lastError: null,
                lastErrorAt: null
            },
            timers: {}
        })

        await dashboardServer.start(0)
        listener = createServer.mock.calls[0].result
        const statusUrl = `http://127.0.0.1:${listener.address().port}/api/status`
        assert.strictEqual(dashboardServer.getRuntimeStatus().listenerCount, 1)

        const startingResponse = await fetch(statusUrl)
        assert.equal(startingResponse.status, 200)
        const startingPayload = await startingResponse.json()
        assert.equal(startingPayload.status, 'starting')
        assert.equal(startingPayload.components.dashboard, 'ok')
        assert.equal(startingPayload.components.subscriptionRuntime, 'starting')
        assert.equal(startingPayload.subscription.runtime.startupPending, true)

        updateChecker.getStatus = () => ({
            running: false,
            runtime: {
                startState: 'error',
                startupPending: false,
                initialized: false,
                initializing: false,
                ready: false,
                lastError: 'init failed',
                lastErrorAt: 123
            },
            timers: {}
        })

        const degradedResponse = await fetch(statusUrl)
        assert.equal(degradedResponse.status, 200)
        const degradedPayload = await degradedResponse.json()
        assert.equal(degradedPayload.status, 'degraded')
        assert.equal(degradedPayload.components.subscriptionRuntime, 'degraded')
        assert.equal(degradedPayload.subscription.runtime.lastError, 'init failed')
    } finally {
        createServer.mock.restore()
        updateChecker.getStatus = originalGetStatus
        await dashboardServer.stop()
    }

    assert.strictEqual(listener.listening, false)
    assert.strictEqual(dashboardServer.getRuntimeStatus().listenerCount, 0)
    console.log('PASS dashboard status readiness')
}

run().catch((error) => {
    console.error(error)
    process.exitCode = 1
})
