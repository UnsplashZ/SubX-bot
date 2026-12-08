#!/usr/bin/env node
import assert from 'assert'
import { resolveEffectivePreviewGradientColors } from '../../../dashboard/src/pages/settings/components/previewGradientModel.js'

function testResolveEffectivePreviewGradientColors() {
  const resolved = resolveEffectivePreviewGradientColors(
    {
      previewGradientColor1: '#f6b7d8',
      previewGradientColor2: 'invalid'
    },
    {
      previewGradientColor1: '#fb7299',
      previewGradientColor2: '#bfd9ff'
    }
  )

  assert.deepStrictEqual(resolved, {
    previewGradientColor1: '#F6B7D8',
    previewGradientColor2: '#BFD9FF'
  })
}

testResolveEffectivePreviewGradientColors()

console.log('PASS preview-gradient-editor')
