import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import GeneralTab from './components/tabs/GeneralTab'
import SyncTab from './components/tabs/SyncTab'
import { AT_ALL_CATEGORY_ITEMS } from './constants/atAll'
import { createDefaultLabelConfig, LABEL_CONFIG_ITEMS } from './constants/labelConfig'
import { createDefaultGroupFormData, mapGroupConfigToFormData } from './utils/groupForm'

it('maps default and saved label visibility into the group form', () => {
  const defaults = createDefaultLabelConfig()
  expect(createDefaultGroupFormData().labelConfig).toEqual(defaults)
  expect(mapGroupConfigToFormData({}).labelConfig).toEqual(defaults)
  expect(mapGroupConfigToFormData({ labelConfig: { favorite_list: false } }).labelConfig)
    .toEqual({ ...defaults, favorite_list: false })
})

it('shows the saved label selection and toggles individual preview labels', () => {
  function GroupForm() {
    const [formData, setFormData] = useState(() => mapGroupConfigToFormData({ labelConfig: { favorite_list: false } }))
    return <GeneralTab formData={formData} setFormData={setFormData} />
  }

  render(<GroupForm />)
  const labels = within(screen.getByRole('group', { name: '预览卡片标签可见性' }))
  for (const { key, label } of LABEL_CONFIG_ITEMS) {
    expect(labels.getByRole('checkbox', { name: label }).checked).toBe(key !== 'favorite_list')
  }

  const favorites = labels.getByRole('checkbox', { name: '收藏夹' })
  const audio = labels.getByRole('checkbox', { name: '音频' })
  fireEvent.click(favorites)
  expect(favorites).toBeChecked()
  fireEvent.click(audio)
  expect(audio).not.toBeChecked()
  expect(favorites).toBeChecked()
})

it('enables subscription mention rules from the master switch and explains their scope', () => {
  function SyncForm() {
    const [formData, setFormData] = useState(createDefaultGroupFormData)
    return <SyncTab formData={formData} setFormData={setFormData}
      atAllRules={formData.subscriptionAtAllRules} atAllCategoryItems={AT_ALL_CATEGORY_ITEMS}
      atAllTargets={{ manualUsers: [], cookieUsers: [] }} globalBiliStatus={{ isLoggedIn: true }} biliGroups={[]} />
  }

  render(<SyncForm />)
  const manual = screen.getByRole('switch', { name: '手动订阅' })
  expect(manual).toBeDisabled()
  fireEvent.click(screen.getByRole('switch', { name: '订阅推送 @全体成员' }))
  expect(manual).toBeEnabled()
  expect(screen.getByText(/链接解析卡片.*不在.*范围/)).toBeVisible()
})
