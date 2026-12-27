import { Card, Progress, Statistic, Table } from 'antd'
import { useEffect, useState } from 'react'
import { ErrorPanel, LoadingInline } from '../../components/common/ui'
import { api, ApiError, formatDuration, ratingLabels, type StudyDay, type StudyStatistics } from '../../services/api'
import { useAuth } from '../auth/AuthContext'

function reviewTime(ms: number) {
  return ms > 0 && ms < 1000 ? '不到 1 秒' : formatDuration(Math.round(ms / 1000))
}

function Trend({ days }: { days: StudyDay[] }) {
  const max = Math.max(1, ...days.flatMap(day => [day.newSenseCount, day.reviewCount]))
  function bar(value: number, color: string) {
    return <div className="study-trend-value">
      <span aria-hidden="true"><span style={{ width: `${value / max * 100}%`, background: color }} /></span>
      {value}
    </div>
  }
  return <Table<StudyDay> className="stats-block" rowKey="date" size="small" pagination={false} dataSource={days}
    styles={{ header: { cell: { backgroundColor: 'var(--ant-color-bg-container)' } } }}
    tableLayout="fixed" columns={[
      { title: '日期', dataIndex: 'date', width: 72, render: (date: string) =>
        <time dateTime={date}>{date.slice(5).replace('-', '/')}</time> },
      { title: '新增义项', dataIndex: 'newSenseCount', align: 'right',
        render: value => bar(value, 'var(--ant-color-success)') },
      { title: '复习次数', dataIndex: 'reviewCount', align: 'right',
        render: value => bar(value, 'var(--ant-color-primary)') },
    ]} />
}

function Statistics({ stats }: { stats: StudyStatistics }) {
  const today = stats.recentDays[stats.recentDays.length - 1]
  return <div className="study-statistics">
    <Card title={<h3>今日学习</h3>}>
      <div className="study-stats-values">
        <Statistic title="新增义项" value={today.newSenseCount} />
        <Statistic title="复习次数" value={today.reviewCount} />
        <Statistic title="复习用时" value={reviewTime(today.durationMs)} />
      </div>
    </Card>
    <Card title={<h3>累计学习</h3>}>
      <div className="study-stats-values">
        <Statistic title="学习天数" value={stats.studyDays} />
        <Statistic title="复习次数" value={stats.reviewCount} />
        <Statistic title="复习用时" value={reviewTime(stats.durationMs)} />
      </div>
    </Card>
    <Card title={<h3>近七天趋势</h3>}><Trend days={stats.recentDays} /></Card>
    <Card title={<h3>评分分布</h3>} extra={`累计 ${stats.reviewCount} 次`}>
      {stats.reviewCount === 0 ? <p>还没有评分记录。</p> :
        <div className="study-ratings">
          {ratingLabels.map((label, i) => {
            const count = stats.ratingCounts[i]
            const percent = Number((count * 100 / stats.reviewCount).toFixed(1))
            return <div key={label}>
              <div className="section-title-row"><span>{label}</span><span>{count} 次 · {percent}%</span></div>
              <Progress percent={percent} showInfo={false} status="normal" aria-label={label} />
            </div>
          })}
        </div>}
    </Card>
  </div>
}

export default function StudyStats() {
  const { setUser } = useAuth()
  const [stats, setStats] = useState<StudyStatistics>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    api.studyStatistics(controller.signal).then(data => {
      if (!controller.signal.aborted) setStats(data)
    }).catch(cause => {
      if (controller.signal.aborted) return
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setFailed(true)
    })
    return () => controller.abort()
  }, [attempt, setUser])

  return <section aria-label="个人学习统计">
    <h2>个人学习统计</h2>
    <p>每日按北京时间零点划分。复习用时从展示卡片算到提交评分，不含阅读任务用时。</p>
    {failed ? <ErrorPanel message="暂时无法读取学习统计。" onRetry={() => {
      setFailed(false)
      setAttempt(value => value + 1)
    }} /> : stats ? <Statistics stats={stats} /> : <LoadingInline label="正在读取学习统计" />}
  </section>
}
