import { HistoryOutlined } from '@ant-design/icons'
import { Button, Divider, Flex, Modal, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { ErrorPanel, LoadingInline, Notice } from '../../components/common/ui'
import { api, ApiError, ratingLabels, type ReviewHistory, type StudyCard } from '../../services/api'
import { useAuth } from '../auth/AuthContext'

const phases = ['新卡', '学习中', '复习中', '重学中']
const beijingTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

function Timestamp({ value }: { value: string }) {
  return <time dateTime={value}>{beijingTime.format(new Date(value))}</time>
}

function History({ cardId }: { cardId: number }) {
  const { setUser } = useAuth()
  const [history, setHistory] = useState<ReviewHistory>()
  const [error, setError] = useState<'unavailable' | 'retry'>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    api.reviewHistory(cardId, controller.signal).then(result => {
      if (!controller.signal.aborted) setHistory(result)
    }).catch(cause => {
      if (controller.signal.aborted) return
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setError(cause instanceof ApiError && cause.status === 404 ? 'unavailable' : 'retry')
    })
    return () => controller.abort()
  }, [cardId, attempt, setUser])

  if (error === 'unavailable') return <Notice tone="error">这张卡片已不可用。</Notice>
  if (error) return <ErrorPanel message="暂时无法读取复习记录。" onRetry={() => {
    setError(undefined)
    setAttempt(value => value + 1)
  }} />
  if (!history) return <LoadingInline label="正在读取复习记录" />

  return <Flex vertical gap={12}>
    <Flex align="center" wrap gap={12}>
      <Tag color="blue">{phases[history.state]}</Tag>
      <span>累计评分 {history.reviewCount} 次</span>
    </Flex>
    {history.dueTime && <Flex gap={8} wrap>当前到期时间<Timestamp value={history.dueTime} /></Flex>}
    {history.recentReviews.length ? <>
      <Divider style={{ marginBlock: 0 }} />
      <Typography.Text type="secondary">最近 {history.recentReviews.length} 次评分（北京时间）</Typography.Text>
      {history.recentReviews.map(({ reviewTime, rating, durationMs }, i) =>
        <Flex key={i} align="center" justify="space-between" gap={8} wrap>
          <Timestamp value={reviewTime} />
          <Flex align="center" gap={8}>
            <Tag>{ratingLabels[rating - 1]}</Tag>
            <Typography.Text type="secondary">{durationMs < 1000 ? '不到 1 秒' : `${Math.round(durationMs / 1000)} 秒`}</Typography.Text>
          </Flex>
        </Flex>)}
    </> : <Typography.Text type="secondary">这个义项还没有评分记录。</Typography.Text>}
  </Flex>
}

export default function ReviewHistoryButton({ card, disabled }: { card: StudyCard; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const { word, targetDefinition, sourceDefinition } = card.content
  return <>
    <Button icon={<HistoryOutlined aria-hidden />} disabled={disabled} onClick={() => setOpen(true)}>复习记录</Button>
    <Modal title="复习记录" open={open} onCancel={() => setOpen(false)} centered
      footer={<Button onClick={() => setOpen(false)}>返回学习</Button>}>
      <Flex vertical gap={16}>
        <Typography.Text strong style={{ overflowWrap: 'anywhere' }}>
          {word}　{targetDefinition || sourceDefinition || '暂无释义'}
        </Typography.Text>
        {open && <History cardId={card.cardId} />}
      </Flex>
    </Modal>
  </>
}
