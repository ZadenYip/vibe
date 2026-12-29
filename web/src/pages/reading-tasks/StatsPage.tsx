import { ReloadOutlined } from '@ant-design/icons'
import { Button, Card, Flex, Grid, Statistic, Table, Tag } from 'antd'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  api, errorMessage, formatDate, formatDuration, type ReadingTask, type StatsGroup,
  type StatsSummary, type StudentStats, type StudentStatsPage,
} from '../../services/api'
import { ErrorPanel, LoadingInline, Pagination } from '../../components/common/ui'
import './stats.css'
import { taskListLocation } from './taskListLocation'

function Summary({ data }: { data: StatsSummary }) {
  return <Card className="task-stats-summary">
    <Flex vertical gap={16}>
      <h2>在班学生汇总</h2>
      <div className="task-stats-totals">
        <Statistic title="有记录 / 在班人数" value={data.recordedCount} suffix={`/ ${data.memberCount}`} />
        <Statistic title="总阅读时长" value={formatDuration(data.readingDurationSeconds)} />
        <Statistic title="总查词次数" value={data.lookupCount} />
        <Statistic title="新增释义合计" value={data.newSenseCount} />
      </div>
      <p className="muted-label">有阅读时长、查词或新增释义，均算有记录。汇总不含已退班学生。</p>
    </Flex>
  </Card>
}

function studentName(row: StudentStats) {
  return <Flex align="center" wrap gap={8}>
    {row.nickname || '未设置昵称'}{row.hasLeftClass && <Tag>已退班</Tag>}
  </Flex>
}

function Students({ rows }: { rows: StudentStats[] }) {
  const { sm } = Grid.useBreakpoint()
  if (!sm) return <Flex vertical gap={12}>
    {rows.map(row => <Card key={row.studentId} size="small">
      <Flex vertical gap={8}>
        {studentName(row)}
        <Flex wrap gap={12} className="muted-label">
          <span>阅读 {formatDuration(row.readingDurationSeconds)}</span>
          <span>查词 {row.lookupCount} 次</span>
          <span>新增 {row.newSenseCount} 个释义</span>
        </Flex>
      </Flex>
    </Card>)}
  </Flex>
  return <Table<StudentStats> rowKey="studentId" dataSource={rows} pagination={false}
    columns={[
      { title: '学生', render: (_, row) => studentName(row) },
      { title: '阅读时长', dataIndex: 'readingDurationSeconds', align: 'right', render: value => formatDuration(value) },
      { title: '查词次数', dataIndex: 'lookupCount', align: 'right' },
      { title: '新学习释义', dataIndex: 'newSenseCount', align: 'right' },
    ]} />
}

const groups = ['all', 'recorded', 'unrecorded', 'left'] as const
const labels = { all: '全部', recorded: '有记录', unrecorded: '无记录', left: '已退班' }
const empty = {
  all: '暂无在班学生或历史记录', recorded: '在班学生暂无阅读记录',
  unrecorded: '所有在班学生都已有记录', left: '暂无已退班学生的历史记录',
}

export default function StatsPage() {
  const { classId: classIdParam, taskId: taskIdParam } = useParams()
  const classId = Number(classIdParam)
  const taskId = Number(taskIdParam)
  const [params, setParams] = useSearchParams()
  const tasks = taskListLocation(classId, params, 'listPage')
  const rawPage = Number(params.get('page'))
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1
  const group = groups.find(value => value === params.get('group')) ?? 'all'
  const [attempt, setAttempt] = useState(0)
  const taskKey = `${classId}/${taskId}`
  const requestKey = `${taskKey}/${group}/${page}/${attempt}`
  const [response, setResponse] = useState<{
    key: string; taskKey: string; data?: StudentStatsPage; task?: ReadingTask; error?: string
  }>()
  const loading = response?.key !== requestKey
  const error = !loading && response?.error
  const task = response?.taskKey === taskKey ? response.task : undefined
  const result = response?.taskKey === taskKey ? response.data : undefined
  const retry = () => setAttempt(n => n + 1)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    Promise.all([api.stats(classId, taskId, page, group, signal), api.taskPreview(classId, taskId)])
      .then(([data, detail]) => {
        if (!signal.aborted) setResponse({ key: requestKey, taskKey, data, task: detail })
      }).catch(caught => {
        if (!signal.aborted) setResponse({ key: requestKey, taskKey, error: errorMessage(caught) })
      })
    return () => controller.abort()
  }, [classId, taskId, page, group, requestKey, taskKey])

  function show(next: StatsGroup, nextPage = 1) {
    const search = new URLSearchParams(tasks.origin)
    search.set('page', String(nextPage))
    search.set('group', next)
    setParams(search)
  }
  const summary = result?.summary
  const counts = summary && {
    all: summary.memberCount + summary.leftCount, recorded: summary.recordedCount,
    unrecorded: summary.memberCount - summary.recordedCount, left: summary.leftCount,
  }
  const editPath = tasks.edit(taskId)

  return (
    <div className="page-content roster-page">
      <div className="breadcrumbs">
        <Link to={tasks.list}>班级任务</Link><span>/</span>
        <Link to={editPath}>{task?.title || '任务'}</Link><span>/</span><span>学生统计</span>
      </div>
      <div className="page-heading">
        <div>
          <h1>阅读统计</h1>
          {task && <p>{task.title} · 发布于 {formatDate(task.publishTime)}</p>}
        </div>
        <Flex gap={12} align="center">
          <Button icon={<ReloadOutlined aria-hidden />} onClick={retry} disabled={loading}>刷新统计</Button>
          <Link className="action-link" to={editPath}>编辑任务 ↗</Link>
        </Flex>
      </div>
      {summary && !error && <Summary data={summary} />}
      <section className="section-block stats-block">
        <div className="section-title-row">
          <h2>学生进度</h2>
          <Flex wrap gap={8} role="group" aria-label="筛选学生">
            {groups.map(value => <Button key={value} type={group === value ? 'primary' : 'default'}
              aria-pressed={group === value} onClick={() => show(value)}>
              {labels[value]}{counts && !error ? ` ${counts[value]}` : ''}
            </Button>)}
          </Flex>
        </div>
        {error ? <ErrorPanel message={error} onRetry={retry} />
          : loading || !result ? <LoadingInline label="正在读取学生统计" />
          : result.studentStats.length ? <>
            <Students rows={result.studentStats} />
            <Pagination page={page} totalPages={result.totalPages} onChange={next => show(group, next)} />
          </> : <div className="empty-state compact">
            <Flex vertical align="center" gap={12}>
              <h3>{page > 1 ? '当前页没有学生记录'
                : group === 'unrecorded' && !summary?.memberCount ? '暂无在班学生' : empty[group]}</h3>
              {page > 1 && <Button onClick={() => show(group)}>返回第一页</Button>}
            </Flex>
          </div>}
      </section>
    </div>
  )
}
