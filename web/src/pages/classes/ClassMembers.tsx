import { TeamOutlined } from '@ant-design/icons'
import { App, Button, Flex, Input, Modal, Pagination, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { ErrorPanel, LoadingInline, Notice } from '../../components/common/ui'
import { api, ApiError, errorMessage, type ClassMember, type ClassRoom, type MemberPage } from '../../services/api'
import { useAuth } from '../auth/AuthContext'
import './members.css'

type Props = { classroom: ClassRoom; onCount: (count: number) => void; disabled: boolean }

export default function ClassMembers({ classroom, onCount, disabled }: Props) {
  const { message } = App.useApp()
  const { setUser } = useAuth()
  const [input, setInput] = useState('')
  const [request, setRequest] = useState<{ page: number; query: string }>()
  const [result, setResult] = useState<MemberPage>()
  const [error, setError] = useState('')
  const [target, setTarget] = useState<ClassMember>()
  const [busy, setBusy] = useState(false)
  const [removeError, setRemoveError] = useState('')
  const query = request?.query ?? ''

  function load(page: number, search = query) {
    setResult(undefined)
    setError('')
    setRequest({ page, query: search })
  }

  useEffect(() => {
    if (!request) return
    const controller = new AbortController()
    const { signal } = controller
    api.classMembers(classroom.id, request.page, request.query, signal).then(data => {
      if (signal.aborted) return
      setResult(data)
      onCount(data.member_count)
    }).catch(cause => {
      if (signal.aborted) return
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setError(errorMessage(cause))
    })
    return () => controller.abort()
  }, [classroom.id, request, onCount, setUser])

  async function remove() {
    if (!target || !result || busy) return
    setBusy(true)
    setRemoveError('')
    try {
      await api.removeMember(classroom.id, target.student_id)
      message.success(`已将 ${target.login_id} 移出本班`)
      setTarget(undefined)
      onCount(Math.max(0, result.member_count - 1))
      load(result.page)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setRemoveError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return <>
    <Button icon={<TeamOutlined aria-hidden />} disabled={disabled}
      onClick={() => { setInput(''); load(1, '') }}>班级成员</Button>
    <Modal open={!!request} title="班级成员" footer={null} width={560}
      keyboard={!target} onCancel={() => { if (!target) setRequest(undefined) }}>
      <Flex vertical gap={16} className="class-members">
        <form onSubmit={event => { event.preventDefault(); load(1, input.trim()) }}>
          <Flex gap={8}>
            <Input aria-label="昵称或登录 ID" placeholder="昵称或登录 ID" maxLength={32}
              allowClear value={input} onChange={event => setInput(event.target.value)}
              onClear={() => load(1, '')} />
            <Button type="primary" htmlType="submit">搜索</Button>
          </Flex>
        </form>
        {error ? <ErrorPanel message={error} onRetry={() => load(request?.page ?? 1)} />
          : !result ? <LoadingInline label="正在读取班级成员" />
          : <>
            <Flex align="center" justify="space-between" wrap gap={8}>
              <Typography.Text type="secondary" role="status">
                {query && `「${query}」匹配 ${result.total} 人 · `}全班 {result.member_count} 人
              </Typography.Text>
              {query && <Button size="small" onClick={() => { setInput(''); load(1, '') }}>查看全部</Button>}
            </Flex>
            {result.members.length === 0
              ? <div className="member-empty">{result.member_count ? '没有匹配的学生' : '班级暂无学生'}</div>
              : <ul className="member-list" key={result.page}>
                {result.members.map(member => <li key={member.student_id}>
                  <Flex align="center" justify="space-between" gap={12}>
                    <Flex vertical gap={4}>
                      <strong>{member.nickname}</strong>
                      <Typography.Text type="secondary">登录 ID　{member.login_id}</Typography.Text>
                    </Flex>
                    <Button danger aria-label={`移除 ${member.login_id}`}
                      onClick={() => { setRemoveError(''); setTarget(member) }}>移除</Button>
                  </Flex>
                </li>)}
              </ul>}
            <Pagination simple={{ readOnly: true }} align="center" hideOnSinglePage
              current={result.page} total={result.total_pages} pageSize={1} showSizeChanger={false}
              onChange={page => load(page)} />
          </>}
      </Flex>
    </Modal>
    <Modal open={!!target} title="移除班级成员？" okText="确认移除"
      okButtonProps={{ danger: true, 'aria-label': '确认移除' }}
      confirmLoading={busy} cancelButtonProps={{ disabled: busy }} keyboard={!busy}
      closable={!busy} mask={{ closable: !busy }} onOk={remove} onCancel={() => setTarget(undefined)}>
      <Flex vertical gap={12} className="class-members">
        <div>将 <strong>{target?.nickname}</strong>（登录 ID　{target?.login_id}）移出「{classroom.name}」？</div>
        <div>移除后，该学生无法再进入本班任务。个人学习卡、复习记录和历史统计会保留，学生仍可凭有效邀请重新加入。</div>
        {removeError && <Notice tone="error">{removeError}</Notice>}
      </Flex>
    </Modal>
  </>
}
