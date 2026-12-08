import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import personalBadge from '../../../../assets/verify/PERSONAL_OFFICIAL_VERIFY.svg'
import organizationBadge from '../../../../assets/verify/ORGANIZATION_OFFICIAL_VERIFY.svg'
import SubscriptionsTab from './SubscriptionsTab'

it('renders the matching verification badge only for verified subscriptions', () => {
  const subscriptions = [
    { type: 'user', value: '101', name: '个人账号', officialVerify: { type: 0, desc: '个人认证' } },
    { type: 'user', value: '102', name: '机构账号', officialVerify: { type: 1, desc: '机构认证' } },
    { type: 'user', value: '103', name: '普通账号', officialVerify: { type: -1 } }
  ]
  render(<SubscriptionsTab subscriptions={subscriptions} subTypes={[{ value: 'user', label: '用户' }]} />)

  const personal = within(screen.getByRole('row', { name: /个人账号/ }))
  const organization = within(screen.getByRole('row', { name: /机构账号/ }))
  const unverified = within(screen.getByRole('row', { name: /普通账号/ }))
  expect(personal.getByRole('img', { name: '用户认证图标' })).toHaveAttribute('src', personalBadge)
  expect(organization.getByRole('img', { name: '用户认证图标' })).toHaveAttribute('src', organizationBadge)
  expect(unverified.queryByRole('img', { name: '用户认证图标' })).not.toBeInTheDocument()
})
