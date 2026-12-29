import { CopyOutlined, UsergroupAddOutlined } from '@ant-design/icons'
import { App, Button, Input, Modal } from 'antd'
import { useState, type FormEvent } from 'react'
import { Notice } from '../../components/common/ui'
import { api, ApiError, errorMessage, type ClassRoom } from '../../services/api'
import { useAuth } from '../auth/AuthContext'
import './invitation.css'

type Step = 'create' | 'share' | 'revoke'

export default function ClassInvitation({ classroom }: { classroom: ClassRoom }) {
  const { message } = App.useApp()
  const { setUser } = useAuth()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('create')
  const [passphrase, setPassphrase] = useState('')
  const [invite, setInvite] = useState<{ code: string; link: string; protected: boolean }>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function show(next: Step) {
    setError('')
    setPassphrase('')
    setStep(next)
    setOpen(true)
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const { invite_code: code } = await api.createJoinLink(classroom.id, passphrase)
      const link = new URL('/join-class', window.location.origin)
      link.searchParams.set('invite_code', code)
      setInvite({ code, link: link.href, protected: !!passphrase })
      show('share')
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  async function revoke() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api.revokeJoinLink(classroom.id)
      message.success('邀请已撤销')
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404 && cause.code === 'INVITE_NOT_FOUND') {
        message.info('邀请已不存在')
      } else {
        if (cause instanceof ApiError && cause.status === 401) setUser(null)
        else setError(errorMessage(cause))
        return
      }
    } finally {
      setBusy(false)
    }
    setInvite(undefined)
    setOpen(false)
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      message.success(`${label}已复制`)
    } catch {
      message.warning('无法自动复制，请选中文字手动复制。')
    }
  }

  return <>
    <Button icon={<UsergroupAddOutlined aria-hidden />} onClick={() => show(invite ? 'share' : 'create')}>邀请学生</Button>
    <Modal open={open} title={step === 'revoke' ? '撤销班级邀请？' : '邀请学生'}
      footer={null} destroyOnHidden closable={!busy} keyboard={!busy}
      onCancel={() => { if (!busy) setOpen(false) }}>
      <div className="invitation-panel">
        <strong>{classroom.name}</strong>
        {step === 'create' && <form className="invitation-form" onSubmit={create}>
          <p>邀请有效期为 7 天。生成新邀请后，旧链接和邀请码会立即失效。</p>
          <label className="form-field">
            <span>加入暗号（选填）</span>
            <Input.Password aria-label="加入暗号（选填）" value={passphrase} disabled={busy} maxLength={16} autoComplete="new-password"
              placeholder="最多 16 个字符，保留空格" onChange={event => setPassphrase(event.target.value)} />
          </label>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="invitation-actions">
            {invite ? <Button disabled={busy} onClick={() => show('share')}>取消</Button>
              : <Button disabled={busy} danger onClick={() => show('revoke')}>撤销邀请</Button>}
            <Button type="primary" loading={busy} htmlType="submit">生成新邀请</Button>
          </div>
        </form>}
        {step === 'share' && invite && <>
          <p>将链接或邀请码发给学生，生成后 7 天内有效。{invite.protected && '请另行告知学生加入暗号。'}</p>
          {([['邀请链接', invite.link], ['邀请码', invite.code]] as const).map(([label, value]) =>
            <div className="invitation-value" key={label}>
              <div className="invitation-actions">
                <span>{label}</span>
                <Button type="link" icon={<CopyOutlined aria-hidden />} onClick={() => copy(value, label)}>复制{label}</Button>
              </div>
              <p>{value}</p>
            </div>)}
          <div className="invitation-actions">
            <Button danger onClick={() => show('revoke')}>撤销邀请</Button>
            <Button onClick={() => show('create')}>重置邀请</Button>
          </div>
        </>}
        {step === 'revoke' && <>
          <p>当前邀请链接和邀请码将立即失效，已加入的学生不受影响。</p>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="invitation-actions">
            <Button disabled={busy} onClick={() => show(invite ? 'share' : 'create')}>取消</Button>
            <Button danger type="primary" loading={busy} onClick={revoke}>确认撤销</Button>
          </div>
        </>}
      </div>
    </Modal>
  </>
}
