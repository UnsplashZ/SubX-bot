'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

describe('unit runner CLI', () => {
    const runner = 'test/runners/run-unit-tests.js'
    const plain = 'test/unit/plain/first.test.js'
    const mocha = 'test/unit/mocha.test.js'
    let root

    function run(...targets) {
        return spawnSync(process.execPath, [runner, ...targets], { cwd: root, encoding: 'utf8' })
    }

    before(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'unit-runner-'))
        for (const file of [runner, 'test/tools/runtime-data-safety.js']) {
            fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true })
            fs.copyFileSync(path.resolve(__dirname, '../../..', file), path.join(root, file))
        }
        // The fixture has no Mocha executable. Its standalone test requires the preload.
        fs.writeFileSync(path.join(root, 'test/tools/isolate-runtime-data.js'), 'global.preloaded = true')
        fs.mkdirSync(path.join(root, path.dirname(plain)), { recursive: true })
        fs.writeFileSync(path.join(root, plain), 'require("node:assert/strict").equal(global.preloaded, true)')
        fs.writeFileSync(path.join(root, mocha), 'describe("fixture", () => {})')
    })

    after(() => fs.rmSync(root, { recursive: true, force: true }))

    it('runs overlapping file and directory selections once with isolation', () => {
        const result = run(plain, path.dirname(plain))
        assert.equal(result.status, 0, result.stderr)
        assert.match(result.stdout, /1 unit test files passed/)
    })

    it('rejects an unmatched target before starting any selected file', () => {
        const result = run(plain, 'test/unit/typo')
        assert.equal(result.status, 1)
        assert.match(result.stderr, /No unit tests match test\/unit\/typo/)
        assert.equal(result.stdout, '')
    })

    it('reports the missing executable as a failure in the default suite', () => {
        const result = run()
        assert.equal(result.status, 1)
        assert.match(result.stderr, /ENOENT/)
        assert.match(result.stderr, /1\/2 unit test files failed/)
    })
})
