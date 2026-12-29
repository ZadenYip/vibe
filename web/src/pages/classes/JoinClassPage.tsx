import { ArrowLeftOutlined, UsergroupAddOutlined } from '@ant-design/icons'
import { App, Button, Card, Input } from 'antd'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Notice } from '../../components/common/ui'
import { api, ApiError, errorMessage } from '../../services/api'
import { useAuth } from '../auth/AuthContext'
import './invitation.css'

function invitationCode(input: string) {
  const value = input.trim()
  if (!value.includes('/')) return value
  try {
    const link = new URL(value)
    if (link.origin === window.location.origin && link.pathname === '/join-class') {
      return link.searchParams.get('invite_code') ?? ''
    }
  } catch {
    // Only a code or a complete invitation URL is accepted.
  }
  return ''
}

export default function JoinClassPage() {
  const [params] = useSearchParams()
  const { setUser } = useAuth()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [input, setInput] = useState(params.get('invite_code') ?? '')
  const [passphrase, setPassphrase] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const code = invitationCode(input)
  const invalid = input.trim() !== '' && (!code || code.length > 64)

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !code || invalid) return
    setBusy(true)
    setError('')
    try {
      const joined = await api.joinClass(code, passphrase)
      message.success(joined ? '已加入班级' : '你已在该班级中')
      navigate('/', { replace: true })
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        // Keep the code through login, never the passphrase.
        const search = new URLSearchParams({ invite_code: code })
        await navigate('/join-class?' + search, { replace: true, flushSync: true })
        setUser(null)
      } else if (cause instanceof ApiError && cause.status === 400 && cause.code === 'INVITE_PASSPHRASE_MISMATCH') {
        setError('加入暗号不匹配，请核对后重试。')
      } else if (cause instanceof ApiError && cause.status === 404 && cause.code === 'INVITE_NOT_FOUND') {
        setError('邀请无效或已过期，请向老师获取新邀请。')
      } else setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return <div className="page-content join-class">
    <Link to="/"><ArrowLeftOutlined /> 我的班级</Link>
    <Card>
      <form className="invitation-form" onSubmit={join}>
        <h1>加入班级</h1>
        <label className="form-field">
          <span>邀请码或邀请链接</span>
          <Input aria-label="邀请码或邀请链接" required allowClear value={input} disabled={busy} placeholder="粘贴老师发来的邀请码或链接"
            onChange={event => { setInput(event.target.value); setError('') }} />
        </label>
        <label className="form-field">
          <span>加入暗号（选填）</span>
          <Input.Password aria-label="加入暗号（选填）" value={passphrase} maxLength={16} disabled={busy} autoComplete="off"
            placeholder="老师设置了暗号时填写" onChange={event => { setPassphrase(event.target.value); setError('') }} />
        </label>
        {invalid && <Notice tone="error">请填写有效的邀请码或本站邀请链接。</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        <Button block type="primary" htmlType="submit" loading={busy} disabled={!code || invalid}
          icon={<UsergroupAddOutlined aria-hidden />}>确认加入</Button>
      </form>
    </Card>
  </div>
}
