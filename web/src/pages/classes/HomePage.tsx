import { SearchOutlined, UsergroupAddOutlined } from '@ant-design/icons'
import { Button, Card, Tag, Input, Modal } from 'antd'
import { useAuth } from '../auth/AuthContext'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, errorMessage, type ClassRoom } from '../../services/api'
import { ErrorPanel, LoadingInline, Notice } from '../../components/common/ui'

export default function HomePage() {
  const navigate = useNavigate()
  const teacher = useAuth().user?.role === 2
  const [classes, setClasses] = useState<ClassRoom[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [createError, setCreateError] = useState('')
  const [createdName, setCreatedName] = useState('')
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!loading) return
    let active = true
    api.classes().then(data => {
      if (!active) return
      setClasses(data)
      setLoadError('')
    }).catch(caught => {
      if (active) setLoadError(errorMessage(caught))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [loading])

  const normalizedQuery = query.trim().toLowerCase()
  const visibleClasses = classes.filter((classroom) => classroom.name.toLowerCase().includes(normalizedQuery))

  function openCreateDialog() {
    setName('')
    setDescription('')
    setCreateError('')
    setCreatedName('')
    setOpen(true)
  }

  async function createClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creating || !name.trim()) return
    setCreating(true)
    setCreateError('')
    try {
      const created = await api.createClass(name.trim(), description.trim() || null)
      setClasses((current) => [created, ...current])
      setQuery('')
      setCreatedName(created.name)
      setOpen(false)
    } catch (caught) {
      setCreateError(errorMessage(caught))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="page-content class-home">
      <div className="dashboard-heading">
        <h1>我的班级</h1>
        {teacher ? <Button type="primary" disabled={loading || !!loadError} onClick={openCreateDialog}>
          <span aria-hidden="true">＋</span> 创建班级
        </Button> : <Button type="primary" icon={<UsergroupAddOutlined aria-hidden />} onClick={() => navigate('/join-class')}>
          加入班级
        </Button>}
      </div>

      {loading ? <LoadingInline label="正在读取班级" /> : loadError ? (
        <ErrorPanel message={loadError} onRetry={() => setLoading(true)} />
      ) : (
        <>
          <div className="classes-toolbar">
            <Input className="search-box" allowClear prefix={<SearchOutlined />} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索班级" aria-label="搜索班级" />
            <span className="class-count">{visibleClasses.length} 个班级</span>
          </div>
          {createdName && <Notice tone="success">已创建「{createdName}」</Notice>}
          {classes.length === 0 ? (
            <div className="empty-state class-empty">
              <h2>还没有班级</h2>
              <p>{teacher ? '创建班级后，就可以布置阅读任务。' : '向老师获取邀请码，点击「加入班级」后输入。'}</p>
            </div>
          ) : visibleClasses.length === 0 ? (
            <div className="empty-state class-empty" role="status"><p>没有找到匹配的班级</p></div>
          ) : (
            <div className="class-grid">
              {visibleClasses.map((classroom) => (
                <Link className="class-card" key={classroom.id} to={`/classes/${classroom.id}`}>
                  <Card hoverable>
                    <Tag color="blue">班级</Tag>
                    <h2>{classroom.name}</h2>
                    {classroom.description && <p>{classroom.description}</p>}
                    <div className="class-card-footer"><span>进入班级</span><span className="class-card-arrow" aria-hidden="true">→</span></div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </>
      )}

      {teacher && <Modal open={open} title="创建班级" footer={null} destroyOnHidden
        onCancel={() => { if (!creating) setOpen(false) }}>
        <form className="create-class-form" onSubmit={createClass}>
          <label className="form-field">
            <span>班级名称</span>
            <Input required autoFocus maxLength={16} value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：高一英语 A 班" />
          </label>
          <label className="form-field">
            <span>班级说明 <em>选填</em></span>
            <Input maxLength={128} value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          {createError && <Notice tone="error">{createError}</Notice>}
          <div className="dialog-actions">
            <Button disabled={creating} onClick={() => setOpen(false)}>取消</Button>
            <Button type="primary" htmlType="submit" disabled={creating || !name.trim()}>{creating ? '正在创建…' : '创建班级'}</Button>
          </div>
        </form>
      </Modal>}
    </div>
  )
}
