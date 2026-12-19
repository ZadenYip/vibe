import { LogoutOutlined } from '@ant-design/icons'
import { App, Button, Flex, Modal } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Notice } from '../../components/common/ui'
import { api, ApiError, errorMessage, type ClassRoom } from '../../services/api'
import { useAuth } from '../auth/AuthContext'

export default function LeaveClass({ classroom }: { classroom: ClassRoom }) {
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
      await api.leaveClass(classroom.id)
      message.success(`已退出「${classroom.name}」`)
      navigate('/', { replace: true })
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else if (cause instanceof ApiError && cause.status === 404) setError('班级不存在或已删除，请返回我的班级查看。')
      else setError(errorMessage(cause))
      setBusy(false)
    }
  }

  return <>
    <Button danger icon={<LogoutOutlined aria-hidden />} onClick={() => { setError(''); setOpen(true) }}>
      退出班级
    </Button>
    <Modal open={open} title="退出班级？" okText="确认退出" okButtonProps={{ danger: true }}
      confirmLoading={busy} cancelButtonProps={{ disabled: busy }} closable={!busy}
      keyboard={!busy} mask={{ closable: !busy }} onOk={confirm} onCancel={() => setOpen(false)}>
      <Flex vertical gap={12}>
        <strong>{classroom.name}</strong>
        <div>退出后，你将无法访问该班级的阅读任务。已有学习卡仍可在「学习」中复习。</div>
        {error && <Notice tone="error">{error}</Notice>}
      </Flex>
    </Modal>
  </>
}
