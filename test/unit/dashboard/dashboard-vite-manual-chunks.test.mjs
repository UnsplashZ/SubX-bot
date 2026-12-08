import assert from 'node:assert/strict'
import { describe, it } from 'mocha'

import viteConfig, { getPackageName } from '../../../dashboard/vite.config.js'

describe('dashboard vite manual chunks', function () {
    it('按 node_modules 包名解析 scoped 与普通包名', function () {
        assert.equal(getPackageName('/repo/dashboard/node_modules/lucide-react/dist/esm/icons/x.js'), 'lucide-react')
        assert.equal(getPackageName('/repo/dashboard/node_modules/@vitejs/plugin-react/dist/index.js'), '@vitejs/plugin-react')
        assert.equal(getPackageName('/repo/dashboard/src/App.jsx'), '')
    })

    it('build.manualChunks 将关键依赖拆到稳定 vendor chunk', function () {
        const { build } = viteConfig({ mode: 'test', command: 'build' })
        const { manualChunks } = build.rollupOptions.output
        const cases = [
            ['/repo/dashboard/node_modules/lucide-react/dist/esm/icons/circle.js', 'vendor-icons'],
            ['/repo/dashboard/node_modules/react/index.js', 'vendor-react'],
            ['/repo/dashboard/node_modules/react-dom/client.js', 'vendor-react'],
            ['/repo/dashboard/node_modules/react-router-dom/dist/index.js', 'vendor-react'],
            ['/repo/dashboard/node_modules/recharts/es6/chart/LineChart.js', 'vendor-charts'],
            ['/repo/dashboard/node_modules/d3-scale/src/index.js', 'vendor-charts'],
            ['/repo/dashboard/node_modules/d3-array/src/index.js', 'vendor-charts'],
            ['/repo/dashboard/node_modules/framer-motion/dist/es/index.mjs', 'vendor-motion'],
            ['/repo/dashboard/node_modules/axios/lib/axios.js', 'vendor-http'],
            ['/repo/dashboard/src/App.jsx', undefined]
        ]

        for (const [id, chunkName] of cases) {
            assert.equal(manualChunks(id), chunkName, `${id} should map to ${chunkName}`)
        }
    })
})
