import { Button } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams, useBlocker } from 'react-router-dom'
import { api, errorMessage, formatDate, type TaskDraft, taskIdFromName } from '../../services/api'
import { ConfirmDialog, ErrorPanel, LoadingScreen, Notice, SaveIndicator } from '../../components/common/ui'
import { DraftFieldsForm } from '../../components/reading-tasks/TaskEditorFields'

import { toDraftFields, type DraftFields } from './types'
import { taskListLocation } from './taskListLocation'
const serialize = (fields: DraftFields) => JSON.stringify(fields)

export default function DraftEditorPage() {
  const { classId: classIdParam } = useParams()
  const [searchParams] = useSearchParams()
  const classId = Number(classIdParam)
  const tasks = taskListLocation(classId, searchParams, 'listPage')
  const taskId = Number(searchParams.get('task'))
  const validAddress = Number.isSafeInteger(classId) && classId > 0 && Number.isSafeInteger(taskId) && taskId > 0
  const navigate = useNavigate()
  const [fields, setFields] = useState<DraftFields>({ title: '', requirements: '', content: '' })
  const latestRef = useRef(fields)
  const savedRef = useRef<DraftFields | null>(null)
  const savePromiseRef = useRef<Promise<void> | null>(null)
  const [savedFields, setSavedFields] = useState<DraftFields | null>(null)
  const [task, setTask] = useState<TaskDraft | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [pageError, setPageError] = useState('')
  const [publishOpen, setPublishOpen] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const isDirty = savedFields !== null && serialize(fields) !== serialize(savedFields)
  const blocker = useBlocker(() => isDirty)

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    const leave = window.confirm('草稿有尚未保存的改动。离开此页面会丢失这些改动，仍要离开吗？')
    if (leave) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (savedRef.current && serialize(latestRef.current) !== serialize(savedRef.current)) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  useEffect(() => {
    if (!validAddress) return
    let cancelled = false
    api.getOrCreateDraft(classId).then((loaded) => {
      if (cancelled) return
      if (taskIdFromName(loaded.name) !== taskId) {
        setPageError('草稿已切换，请返回班级任务列表后重新打开。')
        return
      }
      const initial = toDraftFields(loaded)
      latestRef.current = initial
      savedRef.current = initial
      setSavedFields(initial)
      setFields(initial)
      setTask(loaded)
    }).catch((caught) => {
      if (!cancelled) setPageError(errorMessage(caught))
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [classId, taskId, validAddress])

  const persistLatest = useCallback(async () => {
    if (!task || !savedRef.current) return
    while (true) {
      if (savePromiseRef.current) {
        await savePromiseRef.current
        if (serialize(latestRef.current) === serialize(savedRef.current)) return
      }
      const snapshot = { ...latestRef.current }
      if (serialize(snapshot) === serialize(savedRef.current)) return
      setSaving(true)
      setSaveError('')
      const request = api.saveDraft(classId, taskId, {
        title: snapshot.title,
        requirements: snapshot.requirements.trim() ? snapshot.requirements : null,
        content: snapshot.content,
      }).then((saved) => {
        const normalized = toDraftFields(saved)
        savedRef.current = normalized
        setSavedFields(normalized)
        setTask(saved)
        if (serialize(latestRef.current) === serialize(snapshot) && serialize(snapshot) !== serialize(normalized)) {
          latestRef.current = normalized
          setFields(normalized)
        }
      }).catch((caught) => {
        setSaveError(errorMessage(caught))
        throw caught
      }).finally(() => {
        savePromiseRef.current = null
        setSaving(false)
      })
      savePromiseRef.current = request
      await request
      if (serialize(latestRef.current) === serialize(savedRef.current)) return
    }
  }, [classId, task, taskId])

  useEffect(() => {
    if (loading || !savedRef.current || !isDirty) return
    const timeout = window.setTimeout(() => { void persistLatest().catch(() => undefined) }, 800)
    return () => window.clearTimeout(timeout)
  }, [fields, isDirty, loading, persistLatest])

  function updateField<K extends keyof DraftFields>(key: K, value: DraftFields[K]) {
    const next = { ...latestRef.current, [key]: value }
    latestRef.current = next
    setFields(next)
  }

  async function publish() {
    setPublishing(true)
    setPageError('')
    try {
      await persistLatest()
      const published = await api.publish(classId, taskId)
      navigate(tasks.edit(taskIdFromName(published.name)), { replace: true })
    } catch (caught) {
      setPageError(errorMessage(caught))
    } finally {
      setPublishing(false)
      setPublishOpen(false)
    }
  }

  if (!validAddress || (pageError && !task)) return <main className="page-content">
    <ErrorPanel message={validAddress ? pageError : '草稿地址无效，请从班级任务列表重新打开。'}
      onRetry={() => navigate(tasks.list)} retryLabel="返回任务列表" />
  </main>
  if (loading) return <main className="page-content"><LoadingScreen label="正在打开草稿" /></main>

  return (
    <main className="editor-page">
      <div className="breadcrumbs"><Link to={tasks.list}>班级任务</Link><span>/</span><span>编辑草稿</span></div>
      <div className="editor-heading">
        <div><h1>编辑阅读任务</h1><p>内容自动保存。标题和正文补齐后即可发布。</p></div>
        <div className="editor-actions"><SaveIndicator saving={saving} error={saveError} dirty={isDirty} /><Button type="primary" onClick={() => setPublishOpen(true)} disabled={publishing || !fields.title.trim() || !fields.content.trim()}>发布任务 <span aria-hidden="true">→</span></Button></div>
      </div>
      {pageError && <Notice tone="error">{pageError}</Notice>}
      <DraftFieldsForm fields={fields} updateField={updateField} />
      <div className="editor-bottom"><span>最后保存 {task?.updateTime ? formatDate(task.updateTime) : '—'}</span><Button type="link" onClick={() => void persistLatest().catch(() => undefined)} disabled={saving || !isDirty}>立即保存</Button></div>
      {publishOpen && <ConfirmDialog title="发布阅读任务？" description={isDirty ? '发布前会先保存当前编辑内容。发布后任务将出现在学生的班级列表中。' : '发布后任务将出现在学生的班级列表中。'} confirmLabel={publishing ? '正在保存并发布…' : isDirty ? '保存并发布' : '确认发布'} disabled={publishing} onCancel={() => setPublishOpen(false)} onConfirm={() => void publish()} />}
    </main>
  )
}
