#!/usr/bin/env node
import assert from 'assert'
import { LABEL_CONFIG_ITEMS, createDefaultLabelConfig, mergeLabelConfig } from '../../../dashboard/src/pages/groups/constants/labelConfig.js'

const expectedKeys = [
  'interactive_video',
  'favorite_list',
  'audio',
  'audio_list',
  'topic',
  'channel_series',
  'article_list',
  'note',
  'cheese_video'
]

const defaults = createDefaultLabelConfig()
const itemKeys = LABEL_CONFIG_ITEMS.map((item) => item.key)
const merged = mergeLabelConfig({ favorite_list: false })

expectedKeys.forEach((key) => {
  assert.strictEqual(defaults[key], true, `默认标签配置应包含 ${key}`)
  assert.ok(itemKeys.includes(key), `Dashboard 标签项应包含 ${key}`)
  assert.strictEqual(merged[key], key !== 'favorite_list', `群组标签合并结果错误: ${key}`)
})

console.log('PASS dashboard-group-form-labels')
