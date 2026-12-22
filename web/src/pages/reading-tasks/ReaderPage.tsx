import { Button } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, ApiError, errorMessage, formatDate, type ReadingTask } from '../../services/api'
import { ErrorPanel, LoadingInline, Notice } from '../../components/common/ui'
import { useAuth } from '../auth/AuthContext'
import DictionaryText from './DictionaryText'
import { taskListLocation } from './taskListLocation'
import './ReaderPage.css'

export default function ReaderPage() {
  const { classId, taskId } = useParams()
  return <Reader key={classId + '/' + taskId} classId={Number(classId)} taskId={Number(taskId)} />
}

function Reader({ classId, taskId }: { classId: number; taskId: number }) {
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const [params] = useSearchParams()
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const [windowId] = useState(() => crypto.randomUUID())
  const [task, setTask] = useState<ReadingTask>()
  const [attempt, setAttempt] = useState(0)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [warning, setWarning] = useState('')
  const [stopped, setStopped] = useState(false)
  const reading = task?.content !== undefined

  const handleFailure = useCallback((cause: unknown) => {
    if (cause instanceof ApiError) {
      if (cause.status === 401) {
        setUser(null)
        return
      }
      if (cause.status === 404 || cause.code === 'READING_WINDOW_REPLACED') {
        window.alert(cause.status === 404 ? '任务不存在或不可访问' : '检测到其他设备或窗口正在阅读')
        navigate('/', { replace: true })
        return
      }
    }
    setError(errorMessage(cause))
  }, [navigate, setUser])

  useEffect(() => {
    let active = true
    api.taskPreview(classId, taskId).then(
      data => { if (active) setTask(data) },
      cause => { if (active) handleFailure(cause) },
    )
    return () => { active = false }
  }, [classId, taskId, attempt, handleFailure])

  async function start() {
    setStarting(true)
    setError('')
    try {
      await api.readingEvent(classId, taskId, 'enter', windowId)
      if (!mounted.current) return
      setTask(await api.taskDetail(classId, taskId))
    } catch (cause) {
      if (mounted.current) handleFailure(cause)
    } finally {
      setStarting(false)
    }
  }

  useEffect(() => {
    if (!reading || stopped) return
    let active = true
    let pending = false
    let lastActivity = Date.now()
    function markActive() {
      if (!document.hidden) lastActivity = Date.now()
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'visibilitychange']
    events.forEach(event => document.addEventListener(event, markActive, true))
    const timer = window.setInterval(async () => {
      if (pending || document.hidden || Date.now() - lastActivity >= 60_000) return
      pending = true
      try {
        await api.readingEvent(classId, taskId, 'heartbeat', windowId)
        if (active) setWarning('')
      } catch (cause) {
        if (!active) return
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) {
          setStopped(true)
          setWarning('')
          handleFailure(cause)
        } else {
          setWarning('计时暂时中断，稍后将自动重试。')
        }
      } finally {
        pending = false
      }
    }, 30_000)
    return () => {
      active = false
      window.clearInterval(timer)
      events.forEach(event => document.removeEventListener(event, markActive, true))
    }
  }, [reading, stopped, classId, taskId, windowId, handleFailure])

  const requirements = <section className="reader-brief">
    <h2>阅读要求</h2>
    <p className="reader-requirements">{task?.requirements || '暂无额外要求'}</p>
  </section>
  return <main className="page-content reader">
    <div className="reader-tools">
      <Link to={taskListLocation(classId, params, 'page').list}>← 返回任务列表</Link>
      {task && <time dateTime={task.publishTime}>发布于 {formatDate(task.publishTime)}</time>}
    </div>
    {error && <ErrorPanel message={error} retryLabel={stopped ? '刷新页面' : '重试'} onRetry={() => {
      if (stopped) window.location.reload()
      else if (task) void start()
      else { setError(''); setAttempt(attempt + 1) }
    }} />}
    {warning && <Notice tone="info">{warning}</Notice>}
    {!task && !error && <LoadingInline label="正在读取任务" />}
    {task && <div className="reader-layout">
      {reading ? <DictionaryText classId={classId} taskId={taskId} title={task.title}
        content={task.content ?? ''} onFailure={handleFailure} requirements={requirements} /> : <>
        <article>
          <h1>{task.title}</h1>
          <p className="dictionary-hint">开始后将显示正文并记录阅读时长。</p>
          {!error && <Button type="primary" disabled={starting} onClick={start}>
            {starting ? '正在打开正文…' : '开始阅读'}
          </Button>}
        </article>
        <aside>{requirements}</aside>
      </>}
    </div>}
  </main>
}
