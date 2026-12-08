import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import api from '../../utils/auth'
import Logs from '../Logs'

afterEach(() => vi.unstubAllGlobals())

it('filters both recent logs and the live subscription when AGENT is selected', async () => {
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data: { logs: [] } })
  const socket = vi.fn(class {
    close = vi.fn()
  })
  vi.stubGlobal('WebSocket', socket)
  render(<Logs />)

  const agent = screen.getByRole('button', { name: 'AGENT', pressed: false })
  expect(get.mock.lastCall[1].params).not.toHaveProperty('channels')
  expect(new URL(socket.mock.lastCall[0]).searchParams.has('channels')).toBe(false)
  const unfilteredSocket = socket.mock.instances.at(-1)

  fireEvent.click(agent)
  expect(agent).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() => {
    expect(get).toHaveBeenLastCalledWith('/api/logs/recent', {
      params: expect.objectContaining({ channels: 'AGENT' }),
    })
    const subscription = new URL(socket.mock.lastCall[0])
    expect(subscription.pathname).toBe('/ws/logs')
    expect(subscription.searchParams.get('channels')).toBe('AGENT')
    expect(unfilteredSocket.close).toHaveBeenCalled()
  })
})
