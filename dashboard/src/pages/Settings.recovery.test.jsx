import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastContext } from '../context/ToastContext'
import api from '../utils/auth'
import Settings from './Settings'

vi.mock('../utils/auth', () => ({ default: { get: vi.fn(), post: vi.fn() } }))

async function renderSettings(recoveryRequired = null) {
  const config = { generation: 8, previewGradientColor1: '#112233', previewGradientColor2: '#445566' }
  const reads = new Map([
    ['/api/config', config],
    ['/api/config/status', { documentGeneration: 8, effectiveGeneration: recoveryRequired ? 7 : 8, recoveryRequired }],
    ['/api/blacklist/global', []],
    ['/api/bili/global-status', { isLoggedIn: false }],
    ['/api/qq-provider/status', { provider: null }],
    ['/api/config/migrations', { migration: null }]
  ])
  api.get.mockImplementation(async url => {
    if (!reads.has(url)) throw new Error(`Unexpected GET ${url}`)
    return { data: reads.get(url) }
  })
  const show = vi.fn()
  render(<ToastContext.Provider value={{ show }}><Settings /></ToastContext.Provider>)
  await screen.findByDisplayValue(config.previewGradientColor1)
  return show
}

describe('Settings', () => {
  beforeEach(() => vi.resetAllMocks())

  it('locks ordinary configuration writes while recovery is required', async () => {
    await renderSettings({ required: true, code: 'CONFIG_RECOVERY_FAILED', reason: 'runtime-reload-failed' })

    expect(screen.getByRole('button', { name: /从磁盘重载/ })).toBeDisabled()
    expect(screen.getByRole('switch', { name: '显示 UID' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: /加入黑名单/ })).toBeDisabled()
    for (const control of screen.getAllByRole('spinbutton')) expect(control).toBeDisabled()
    const save = screen.getByRole('button', { name: '保存氛围色' })
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(api.post).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /恢复运行时/ })).toBeEnabled()
  })

  it('shows the pending and saved states after a general setting changes', async () => {
    await renderSettings()
    api.post.mockResolvedValueOnce({ data: { documentGeneration: 9, effectiveGeneration: 9 } })
    fireEvent.click(screen.getByRole('switch', { name: '显示 UID' }))
    expect(screen.getByText('待保存')).toBeVisible()
    expect(await screen.findByText(/已自动保存/, {}, { timeout: 3000 })).toBeVisible()
    expect(api.post).toHaveBeenCalledExactlyOnceWith('/api/config', expect.objectContaining({
      expectedGeneration: 8, values: expect.objectContaining({ showId: false })
    }))
  })

  it('previews an edited color, rejects an invalid value and saves the valid pair', async () => {
    const show = await renderSettings()
    const first = screen.getByRole('textbox', { name: '氛围色 1十六进制色值' })
    const save = screen.getByRole('button', { name: '保存氛围色' })
    fireEvent.change(first, { target: { value: '#oops' } })
    expect(screen.getByText('请输入 #RRGGBB 格式颜色值')).toBeVisible()
    expect(save).toBeDisabled()
    fireEvent.change(first, { target: { value: '#12ab34' } })
    expect(first).toHaveValue('#12AB34')

    fireEvent.click(screen.getByRole('button', { name: '查看预览' }))
    const dialog = await screen.findByRole('dialog', { name: '预览图效果' })
    const sample = within(dialog).getByRole('img', { name: '氛围色预览' })
    expect(sample.style.backgroundImage).toContain('18, 171, 52')
    expect(sample.style.backgroundImage).toContain('68, 85, 102')
    fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }))
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(api.post).not.toHaveBeenCalled()

    api.post.mockResolvedValueOnce({ data: { documentGeneration: 9 } })
    fireEvent.click(save)
    expect(api.post).toHaveBeenCalledExactlyOnceWith('/api/config', {
      expectedGeneration: 8,
      values: { previewGradientColor1: '#12AB34', previewGradientColor2: '#445566' }
    })
    await waitFor(() => expect(show).toHaveBeenCalledWith('预览图氛围色已保存！', 'success'))
  })
})
