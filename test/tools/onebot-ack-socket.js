'use strict'

const { EventEmitter } = require('node:events')

module.exports = function createAckWebSocket(onSend) {
    const ws = new EventEmitter()
    ws.readyState = 1
    ws.send = (raw, callback) => {
        const payload = JSON.parse(raw)
        onSend(payload)
        callback?.(null)
        process.nextTick(() => ws.emit('message', JSON.stringify({
            status: 'ok', retcode: 0, echo: payload.echo
        })))
    }
    return ws
}
