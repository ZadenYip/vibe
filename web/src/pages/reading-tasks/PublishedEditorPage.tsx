import { Button } from 'antd'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useBlocker, useSearchParams } from 'react-router-dom'
import { taskListLocation } from './taskListLocation'
import { api, errorMessage, formatDate, type ReadingTask, type TaskDraft } from '../../services/api'
import { ErrorPanel, LoadingScreen, Notice, SaveIndicator } from '../../components/common/ui'
import { DraftFieldsForm } from '../../components/reading-tasks/TaskEditorFields'
import { toDraftFields, type DraftFields } from './types'

export default function PublishedEditorPage() {
  const { classId: classIdParam, taskId: taskIdParam } = useParams()
  const classId = Number(classIdParam)
  const [params] = useSearchParams()
  const tasks = taskListLocation(classId, params, 'listPage')
  const taskId = Number(taskIdParam)
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState<ReadingTask | null>(null)
  const [fields, setFields] = useState<DraftFields>({ title: '', requirements: '', content: '' })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dirty = Boolean(loaded && (fields.title !== loaded.title || fields.requirements !== (loaded.requirements ?? '') || fields.content !== loaded.content))
  const blocker = useBlocker(() => dirty)

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('编辑内容尚未保存，仍要离开吗？')) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    let cancelled = false
    api.taskDetail(classId, taskId).then((detail) => {
      if (cancelled) return
      setLoaded(detail)
      setFields(toDraftFields({ title: detail.title, requirements: detail.requirements, content: detail.content || '' }))
    }).catch((caught) => { if (!cancelled) setError(errorMessage(caught)) }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [classId, taskId])

  async function save() {
    if (!loaded || !dirty) return
    const patch: Partial<Pick<TaskDraft, 'title' | 'requirements' | 'content'>> = {}
    if (fields.title !== loaded.title) patch.title = fields.title
    if (fields.requirements !== (loaded.requirements ?? '')) patch.requirements = fields.requirements.trim() ? fields.requirements : null
    if (fields.content !== (loaded.content || '')) patch.content = fields.content
    setBusy(true)
    setError('')
    try {
      const updated = await api.updateTask(classId, taskId, patch)
      const normalized = { ...updated, content: updated.content }
      setLoaded(normalized)
      setFields(toDraftFields(normalized))
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <main className="page-content"><LoadingScreen label="正在读取已发布任务" /></main>
  if (error && !loaded) return <main className="page-content"><ErrorPanel message={error} onRetry={() => navigate(tasks.list)} retryLabel="返回任务列表" /></main>

  return (
    <main className="editor-page">
      <div className="breadcrumbs"><Link to={tasks.list}>班级任务</Link><span>/</span><span>已发布任务</span></div>
      <div className="editor-heading"><div><h1>编辑已发布任务</h1><p>只会提交有改动的字段，已有学生统计会保留。</p></div><div className="editor-actions"><SaveIndicator saving={busy} error={error} dirty={dirty} /><Button type="primary" onClick={() => void save()} disabled={busy || !dirty}>{busy ? '正在保存…' : '保存修改'}</Button></div></div>
      {error && <Notice tone="error">{error}</Notice>}
      <DraftFieldsForm fields={fields} updateField={(key, value) => setFields((current) => ({ ...current, [key]: value }))} />
      <div className="editor-bottom"><span>首次发布于 {loaded?.publishTime ? formatDate(loaded.publishTime) : '—'}</span><Link className="text-button" to={tasks.stats(taskId)}>查看学生统计 →</Link></div>
    </main>
  )
}
