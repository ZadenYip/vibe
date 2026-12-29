import { DeleteOutlined, LogoutOutlined } from '@ant-design/icons'
import { App, Button, Flex, Modal } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Notice } from '../../components/common/ui'
import { api, ApiError, errorMessage, type ClassRoom } from '../../services/api'
import { useAuth } from '../auth/AuthContext'

type Props = { classroom: ClassRoom; action: 'leave' | 'delete'; disabled?: boolean }

export default function ClassRemoval({ classroom, action, disabled }: Props) {
  const leaving = action === 'leave'
  const verb = leaving ? '退出' : '删除'
  const { message } = App.useApp()
  const { setUser } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (leaving) await api.leaveClass(classroom.id)
      else await api.deleteClass(classroom.id)
      message.success(`已${verb}「${classroom.name}」`)
      navigate('/', { replace: true })
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else if (cause instanceof ApiError && cause.status === 404) setError('班级不存在或无权访问，请返回我的班级查看。')
      else setError(errorMessage(cause))
      setBusy(false)
    }
  }

  return <>
    <Button danger disabled={disabled} icon={leaving ? <LogoutOutlined aria-hidden /> : <DeleteOutlined aria-hidden />}
      onClick={() => { setError(''); setOpen(true) }}>
      {verb}班级
    </Button>
    <Modal open={open} title={`${verb}班级？`} okText={`确认${verb}`}
      okButtonProps={{ danger: true, 'aria-label': `确认${verb}` }}
      confirmLoading={busy} cancelButtonProps={{ disabled: busy }} closable={!busy}
      keyboard={!busy} mask={{ closable: !busy }} onOk={confirm} onCancel={() => setOpen(false)}>
      <Flex vertical gap={12}>
        <strong>{classroom.name}</strong>
        <div>{leaving
          ? '退出后，你将无法访问该班级的阅读任务。已有学习卡仍可在「学习」中复习。'
          : '删除后，师生将无法访问该班级和阅读任务，邀请链接和邀请码会立即失效。学生已有的学习卡会保留。当前无法恢复班级。'}</div>
        {error && <Notice tone="error">{error}</Notice>}
      </Flex>
    </Modal>
  </>
}
