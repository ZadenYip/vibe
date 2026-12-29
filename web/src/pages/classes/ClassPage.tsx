import { Button, Flex, Input, Tag } from 'antd'
import { useAuth } from '../auth/AuthContext'
import { formatDuration } from '../../services/api'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, errorMessage, formatDate, type ClassRoom, type TaskPage, taskIdFromName } from '../../services/api'
import { ErrorPanel, Pagination, LoadingScreen } from '../../components/common/ui'
import ClassInvitation from './ClassInvitation'
import ClassMembers from './ClassMembers'
import ClassRemoval from './ClassRemoval'
import { listParams, taskListLocation } from '../reading-tasks/taskListLocation'
import './tasks.css'

export default function ClassPage() {
  const { classId: classIdParam } = useParams()
  const classId = Number(classIdParam)
  const [params] = useSearchParams()
  const location = taskListLocation(classId, params, 'page')
  if (!Number.isSafeInteger(classId) || classId < 1) {
    return <div className="page-content"><Link to="/">班级地址无效，返回我的班级</Link></div>
  }
  return <ClassDetail key={location.list} classId={classId} location={location} />
}

function ClassDetail({ classId, location }: { classId: number; location: ReturnType<typeof taskListLocation> }) {
  const { page: currentPage, query } = location
  const [input, setInput] = useState(query)
  const { user } = useAuth()
  const student = user?.role === 1
  const navigate = useNavigate()
  const [classroom, setClassroom] = useState<(ClassRoom & { member_count: number }) | null>(null)
  const [taskPage, setTaskPage] = useState<TaskPage>()
  const { readingTasks: tasks = [], totalPages = 0, myClassNewSenseCount } = taskPage ?? {}
  const [, setParams] = useSearchParams()
  function search(value: string) {
    const term = value.trim()
    setInput(term)
    if (currentPage !== 1 || term !== query) setParams(listParams(1, term))
  }
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [creatingDraft, setCreatingDraft] = useState(false)
  const updateCount = useCallback((count: number) => {
    setClassroom(current => current && { ...current, member_count: count })
  }, [])

  useEffect(() => {
    if (!loading) return
    let active = true
    Promise.all([api.classDetail(classId), api.tasks(classId, listParams(currentPage, query))]).then(([classData, taskData]) => {
      if (!active) return
      setClassroom(classData)
      setTaskPage(taskData)
      setError('')
    }).catch(caught => {
      if (active) setError(errorMessage(caught))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [loading, classId, currentPage, query])

  async function openDraft() {
    setCreatingDraft(true)
    setError('')
    try {
      const draft = await api.getOrCreateDraft(classId)
      navigate(location.draft(taskIdFromName(draft.name)))
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setCreatingDraft(false)
    }
  }

  return (
    <div className="page-content roster-page">
      <div className="breadcrumbs"><Link to="/">我的班级</Link><span aria-hidden="true">/</span><span>{classroom?.name || '班级任务'}</span></div>
      {loading ? <LoadingScreen label="正在读取班级任务" /> : error ? <ErrorPanel message={error} onRetry={() => setLoading(true)} /> : (
        <>
          <div className="page-heading class-heading">
            <div>
              <div className="class-summary">
                <h1>{classroom?.name}</h1>
                <Tag color="blue">{classroom?.member_count ?? 0} 位学生</Tag>
                {student && myClassNewSenseCount != null && (
                  <Tag color="cyan">我在本班累计新增 {myClassNewSenseCount} 个释义</Tag>
                )}
              </div>
              {classroom?.description && <p>{classroom.description}</p>}
            </div>
            {student && classroom && <ClassRemoval classroom={classroom} action="leave" />}
            {classroom && user?.role === 2 && classroom.teacher_id === user.id && <div className="class-actions">
              <ClassMembers classroom={classroom} onCount={updateCount} disabled={creatingDraft} />
              <ClassInvitation classroom={classroom} />
              <Button type="primary" onClick={openDraft} disabled={creatingDraft}>
                <span aria-hidden="true">＋</span> {creatingDraft ? '正在打开草稿…' : '布置阅读任务'}
              </Button>
              <ClassRemoval classroom={classroom} action="delete" disabled={creatingDraft} />
            </div>}
          </div>
          <section className="section-block task-list-section">
            <div className="section-title-row">
              <h2>已发布任务</h2>
              <form className="task-search" role="search" onSubmit={event => { event.preventDefault(); search(input) }}>
                <Input aria-label="任务标题" placeholder="搜索任务标题" maxLength={50} allowClear
                  value={input} onChange={event => setInput(event.target.value)} onClear={() => search('')} />
                <Button htmlType="submit" type="primary">搜索任务</Button>
              </form>
            </div>
            {query && <Flex wrap align="center" gap={12}>
              <span role="status">标题包含「{query}」</span>
              <Button size="small" onClick={() => search('')}>查看全部任务</Button>
            </Flex>}
            {tasks.length === 0 ? <div className="empty-state compact">
              <Flex vertical align="center" gap={12}>
                <h3>{currentPage > 1 ? '当前页没有任务' : query ? '没有匹配的任务' : '暂无已发布任务'}</h3>
                {currentPage > 1 && <Button onClick={() => setParams(listParams(1, query))}>返回第一页</Button>}
              </Flex>
            </div> : (
              <div className="task-list">
                {tasks.map((task) => {
                  const id = taskIdFromName(task.name)
                  if (student) {
                    const stats = task.myStats
                    const path = location.read(id)
                    return <article className="task-row" key={task.name}>
                      <div className="task-row-main">
                        <Link className="task-title" to={path}>{task.title}</Link>
                        <span className="task-date">发布于 {formatDate(task.publishTime)}</span>
                        {stats && <span className="task-date">已读 {formatDuration(stats.readingDurationSeconds)} · 查词 {stats.lookupCount} 次 · 新增 {stats.newSenseCount} 个释义</span>}
                      </div>
                      <Link className="action-link" to={path}>查看任务 →</Link>
                    </article>
                  }
                  return <article className="task-row" key={task.name}>
                    <div className="task-row-main"><Link to={location.edit(id)} className="task-title">{task.title}</Link><span className="task-date">发布于 {formatDate(task.publishTime)}</span></div>
                    <Link className="action-link" to={location.stats(id)}>查看统计 <span aria-hidden="true">→</span></Link>
                  </article>
                })}
              </div>
            )}
            {totalPages > 0 && <Pagination page={currentPage} totalPages={totalPages} onChange={next => setParams(listParams(next, query))} />}
          </section>
        </>
      )}
    </div>
  )
}
