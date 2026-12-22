import { UserOutlined } from '@ant-design/icons'
import { App, Button, Flex, Input, Modal, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { ErrorPanel, LoadingInline, Notice } from '../../components/common/ui'
import { api, ApiError, errorMessage, type UserProfile } from '../../services/api'
import { useAuth } from './AuthContext'

function nicknameError(value: string) {
  if (!value) return '请输入昵称。'
  if (Array.from(value).length > 16) return '昵称不能超过 16 个字符。'
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) return '昵称不能包含换行或控制字符。'
  return ''
}

export default function ProfileButton() {
  const { user, setUser } = useAuth()
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [profile, setProfile] = useState<UserProfile>()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nickname = input.trim()
  const invalid = nicknameError(nickname)
  const canSave = profile && !busy && !invalid && nickname !== profile.nickname

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const { signal } = controller
    api.profile(signal).then(data => {
      if (signal.aborted) return
      if (data.id !== user?.id || data.role !== user.role) {
        setUser(null)
        return
      }
      setProfile(data)
      setInput(data.nickname)
    }).catch(cause => {
      if (signal.aborted) return
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setError(errorMessage(cause))
    })
    return () => controller.abort()
  }, [open, attempt, user, setUser])

  function load() {
    setProfile(undefined)
    setError('')
    setAttempt(n => n + 1)
    setOpen(true)
  }

  async function save() {
    if (!canSave) return
    setBusy(true)
    setError('')
    try {
      const saved = await api.updateNickname(nickname)
      setOpen(false)
      message.success(`昵称已更新为「${saved.nickname}」`)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else if (cause instanceof ApiError && cause.status === 422) setError('请填写 1–16 个字符的有效昵称。')
      else setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <Button type="link" className="profile-button" onClick={load}>
      <UserOutlined aria-hidden className="profile-icon" />个人资料
    </Button>
    <Modal title="个人资料" open={open} onCancel={() => { if (!busy) setOpen(false) }}
      keyboard={!busy} closable={!busy} mask={{ closable: !busy }} footer={profile ? undefined : null}
      okText="保存昵称" okButtonProps={{ 'aria-label': '保存昵称', htmlType: 'submit', form: 'profile-form', disabled: !canSave }}
      cancelButtonProps={{ disabled: busy }} confirmLoading={busy}>
      {!profile ? error ? <ErrorPanel message={error} onRetry={load} /> : <LoadingInline label="正在读取个人资料" />
        : <form id="profile-form" onSubmit={event => { event.preventDefault(); void save() }}>
          <Flex className="profile-fields" vertical gap={16}>
            <Flex align="center" gap={12} wrap>
              <Typography.Text type="secondary">登录 ID</Typography.Text>
              <strong>{profile.login_id}</strong>
              <Tag color="blue">{profile.role === 1 ? '学生' : '教师'}</Tag>
            </Flex>
            <Flex vertical gap={8}>
              <label htmlFor="profile-nickname">昵称</label>
              <Input id="profile-nickname" value={input} disabled={busy} autoComplete="nickname"
                status={invalid ? 'error' : undefined} aria-invalid={!!invalid} aria-describedby="nickname-hint"
                onChange={event => { setInput(event.target.value); setError('') }} />
              <Typography.Text id="nickname-hint" type={invalid ? 'danger' : 'secondary'} aria-live="polite">
                {invalid || '可输入 1–16 个字符，保存时会去掉首尾空格。'}
              </Typography.Text>
            </Flex>
            {profile.role === 1 && <div>老师在班级名单和任务统计中会看到你的昵称。</div>}
            {error && <Notice tone="error">{error}</Notice>}
          </Flex>
        </form>}
    </Modal>
  </>
}
