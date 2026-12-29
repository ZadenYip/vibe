import { Button, Card, Statistic } from 'antd'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, ApiError, errorMessage, type StudyOverview } from '../../services/api'
import { ErrorPanel, LoadingInline } from '../../components/common/ui'
import { useAuth } from '../auth/AuthContext'
import StudyStats from './StudyStats'
import './study.css'

export default function StudyPage() {
  const { setUser } = useAuth()
  const [revision, setRevision] = useState(0)
  const [counts, setCounts] = useState<StudyOverview>()
  const [error, setError] = useState('')

  function refresh() {
    setCounts(undefined)
    setError('')
    setRevision(value => value + 1)
  }

  useEffect(() => {
    let active = true
    api.studyOverview().then(data => {
      if (active) setCounts(data)
    }).catch(cause => {
      if (!active) return
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setError(errorMessage(cause))
    })
    return () => { active = false }
  }, [revision, setUser])

  const pending = counts ? counts.dueCount + counts.newCount + counts.earlyCount : 0
  return <div className="page-content study-page">
    <div className="page-heading">
      <h1>学习概览</h1>
      {counts && <Button onClick={refresh}>刷新</Button>}
    </div>
    {error ? <ErrorPanel message={error} onRetry={refresh} /> : !counts
      ? <LoadingInline label="正在读取学习进度" />
      : counts.totalCount === 0 ? <section className="empty-state">
        <h2>还没有学习卡片</h2>
        <p>在阅读任务中选中单词，查词后点击释义旁的「加入学习」。</p>
        <Link className="action-link" to="/">我的班级</Link>
      </section> : <Summary counts={counts} pending={pending} />}
    <StudyStats key={revision} />
  </div>
}

function Summary({ counts, pending }: { counts: StudyOverview; pending: number }) {
  const navigate = useNavigate()
  return <section aria-live="polite">
    <div className="section-title-row">
      <div>
        <h2>{pending ? `当前待学习 ${pending} 张` : '当前没有待学习的卡片'}</h2>
        <p>共 {counts.totalCount} 张学习卡片</p>
      </div>
      {pending > 0 && <Button type="primary" onClick={() => navigate('/study/review', { replace: true })}>开始学习</Button>}
    </div>
    <div className="study-metrics">
      <Card><Statistic title="已到期" value={counts.dueCount} /></Card>
      <Card><Statistic title="新卡" value={counts.newCount} /></Card>
      <Card><Statistic title="今日可继续学习" value={counts.earlyCount} /></Card>
    </div>
  </section>
}
