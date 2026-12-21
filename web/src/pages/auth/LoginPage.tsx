import { Button, Card, Input, Radio, type InputRef } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, ApiError, errorMessage, type RegistrationRole } from '../../services/api'
import { LoadingScreen, Notice } from '../../components/common/ui'
import { useAuth } from './AuthContext'

export default function LoginPage() {
  const { user, checked, setUser } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from
  const destination = typeof from === 'string' && /^\/(?![\\/])/.test(from) ? from : '/'
  const [path, search] = destination.split('?')
  const joining = /^\/join-class\/?$/i.test(path)
  const invited = joining && !!new URLSearchParams(search).get('invite_code')
  const idInput = useRef<InputRef>(null)
  const [registering, setRegistering] = useState(false)
  const [selectedRole, setSelectedRole] = useState<RegistrationRole>(1)
  const role = joining ? 1 : selectedRole
  const roleName = role === 2 ? '教师' : '学生'
  const [logId, setLogId] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (checked && user) navigate(registering && !joining ? '/' : destination, { replace: true })
  }, [checked, user, navigate, registering, joining, destination])

  function switchMode() {
    setRegistering(!registering)
    setSelectedRole(1)
    setError('')
    setPassword('')
    setConfirmation('')
    if (registering || joining) idInput.current?.focus()
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (registering && logId !== logId.trim()) {
      setError('登录 ID 首尾不能有空格。')
      idInput.current?.focus()
      return
    }
    if (registering && password !== confirmation) {
      setError('两次输入的密码不一致，请重新确认。')
      return
    }
    setBusy(true)
    setError('')
    let registeredId: number | undefined
    try {
      if (registering) {
        registeredId = (await api.register(logId, password, role)).id
      } else {
        await api.login(logId, password)
      }
      const currentUser = await api.me()
      if (registeredId !== undefined && (currentUser.id !== registeredId || currentUser.role !== role)) {
        throw new Error('注册账号与当前会话不一致')
      }
      setUser(currentUser)
    } catch (caught) {
      if (registeredId !== undefined) {
        setRegistering(false)
        setPassword('')
        setConfirmation('')
        setError(`${roleName}账号已创建，暂时无法恢复登录状态。请使用新账号登录。`)
      } else if (registering && caught instanceof ApiError && caught.code === 'LOGIN_ID_ALREADY_EXISTS') {
        setError('登录 ID 已被使用，请更换 ID 或使用已有账号登录。')
      } else if (registering && caught instanceof ApiError && caught.status === 0) {
        setError('未能确认注册结果。请先尝试登录，避免重复注册。')
      } else {
        setError(errorMessage(caught, registering ? '注册失败，请稍后重试。' : '登录失败，请检查登录 ID 和密码。'))
      }
    } finally {
      setBusy(false)
    }
  }

  if (!checked || user) return <LoadingScreen label="正在恢复登录状态" />
  const registerLabel = joining ? '注册学生账号' : '注册账号'
  const submitLabel = registering ? (busy ? '正在注册…' : '注册并登录') : (busy ? '正在登录…' : '登录')
  const title = registering ? registerLabel : invited ? '班级邀请' : '欢迎回来'
  const roleIntro = role === 2 ? '注册后可创建班级、邀请学生和布置阅读任务。' : '注册后可使用老师发来的邀请码加入班级。'
  const intro = invited
    ? '邀请码已保留。' + (registering ? '注册' : '登录') + '后，请确认加入班级。'
    : registering ? roleIntro : '登录后进入班级，查看阅读任务和进度。'
  return (
    <main className="login-page">
      <Card className="login-card">
        <h1>{title}</h1>
        <p className="login-intro">{intro}</p>
        <form className="login-form" onSubmit={submit} onChange={() => setError('')}>
          {registering && !joining && <>
            <span id="registration-role">注册身份</span>
            <Radio.Group name="role" aria-labelledby="registration-role" block buttonStyle="solid"
              disabled={busy} value={role} onChange={event => setSelectedRole(event.target.value)}>
              <Radio.Button value={1} autoFocus>学生</Radio.Button>
              <Radio.Button value={2}>教师</Radio.Button>
            </Radio.Group>
          </>}
          <label className="field-label" htmlFor="login-id">登录 ID</label>
          <Input ref={idInput} id="login-id" autoComplete="username" required minLength={3} maxLength={16}
            aria-describedby={registering ? 'login-id-help' : undefined}
            value={logId} disabled={busy} onChange={event => setLogId(event.target.value)} />
          {registering && <span className="muted-label" id="login-id-help">3–16 个字符，也会作为班级中的初始昵称。</span>}
          <label className="field-label" htmlFor="login-password">密码</label>
          <Input.Password id="login-password" autoComplete={registering ? 'new-password' : 'current-password'}
            required minLength={registering ? 8 : 6} maxLength={16} disabled={busy}
            placeholder={registering ? '8–16 个字符' : undefined}
            value={password} onChange={event => setPassword(event.target.value)} />
          {registering && <>
            <label className="field-label" htmlFor="confirm-password">确认密码</label>
            <Input.Password id="confirm-password" autoComplete="new-password" required minLength={8} maxLength={16}
              disabled={busy} value={confirmation} onChange={event => setConfirmation(event.target.value)} />
          </>}
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="primary" block htmlType="submit" loading={busy} aria-busy={busy} aria-label={submitLabel}>
            {submitLabel}
          </Button>
        </form>
        <div className="login-footnote">
          <span>{registering ? '已有账号？' : '还没有账号？'}</span>
          <Button type="link" disabled={busy} onClick={switchMode}>
            {registering ? '返回登录' : registerLabel}
          </Button>
        </div>
      </Card>
    </main>
  )
}
