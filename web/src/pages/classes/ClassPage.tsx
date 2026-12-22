import { Button, Tag } from 'antd'
import { useAuth } from '../auth/AuthContext'
import { formatDuration } from '../../services/api'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, errorMessage, formatDate, type ClassRoom, type TaskPage, taskIdFromName } from '../../services/api'
import { ErrorPanel, Pagination, LoadingScreen } from '../../components/common/ui'
import ClassInvitation from './ClassInvitation'
import ClassMembers from './ClassMembers'
import ClassRemoval from './ClassRemoval'

export default function ClassPage() {
  const { classId: classIdParam } = useParams()
  const classId = Number(classIdParam)
  const [page] = useSearchParams()
  const currentPage = Math.max(1, Number(page.get('page') || 1))
  if (!Number.isSafeInteger(classId) || classId < 1) {
    return <div className="page-content"><Link to="/">班级地址无效，返回我的班级</Link></div>
  }
  return <ClassDetail key={`${classId}/${currentPage}`} classId={classId} currentPage={currentPage} />
}

function ClassDetail({ classId, currentPage }: { classId: number; currentPage: number }) {
  const { user } = useAuth()
  const student = user?.role === 1
  const navigate = useNavigate()
  const [classroom, setClassroom] = useState<(ClassRoom & { member_count: number }) | null>(null)
  const [taskPage, setTaskPage] = useState<TaskPage>()
  const { readingTasks: tasks = [], totalPages = 0, myClassNewSenseCount } = taskPage ?? {}
  const [, setPage] = useSearchParams()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [creatingDraft, setCreatingDraft] = useState(false)
  const updateCount = useCallback((count: number) => {
    setClassroom(current => current && { ...current, member_count: count })
  }, [])

  useEffect(() => {
    if (!loading) return
    let active = true
    Promise.all([api.classDetail(classId), api.tasks(classId, currentPage)]).then(([classData, taskData]) => {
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
  }, [loading, classId, currentPage])

  async function openDraft() {
    setCreatingDraft(true)
    setError('')
    try {
      const draft = await api.getOrCreateDraft(classId)
      navigate(`/classes/${classId}/draft?task=${taskIdFromName(draft.name)}`)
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
            <div className="section-title-row"><h2>已发布任务</h2></div>
            {tasks.length === 0 ? <div className="empty-state compact"><h3>暂无已发布任务</h3></div> : (
              <div className="task-list">
                {tasks.map((task) => {
                  const id = taskIdFromName(task.name)
                  if (student) {
                    const stats = task.myStats
                    const path = `/classes/${classId}/tasks/${id}?page=${currentPage}`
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
                    <div className="task-row-main"><Link to={`/classes/${classId}/tasks/${id}/edit`} className="task-title">{task.title}</Link><span className="task-date">发布于 {formatDate(task.publishTime)}</span></div>
                    <Link className="action-link" to={`/classes/${classId}/tasks/${id}/stats`}>查看统计 <span aria-hidden="true">→</span></Link>
                  </article>
                })}
              </div>
            )}
            {totalPages > 0 && <Pagination page={currentPage} totalPages={totalPages} onChange={(next) => setPage({ page: String(next) })} />}
          </section>
        </>
      )}
    </div>
  )
}
