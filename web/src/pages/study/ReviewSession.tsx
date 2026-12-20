import { Button, Card } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, ApiError, errorMessage, ratingLabels, type StudyCard } from '../../services/api'
import { ErrorPanel, LoadingInline, Notice } from '../../components/common/ui'
import { useAuth } from '../auth/AuthContext'
import ReviewExamples from './ReviewExamples'
import ReviewHistoryButton from './ReviewHistoryButton'
import './study.css'

export default function ReviewSession() {
  const navigate = useNavigate()
  const { setUser } = useAuth()
  const [card, setCard] = useState<StudyCard>()
  const [round, setRound] = useState(0)
  const [answer, setAnswer] = useState(false)
  const [saving, setSaving] = useState<number>()
  const [error, setError] = useState('')
  const start = useRef(0)

  useEffect(() => {
    let active = true
    api.draw().then(result => {
      if (!active) return
      if (!result.card) return navigate('/study', { replace: true })
      start.current = performance.now()
      setCard(result.card)
    }).catch(cause => {
      if (!active) return
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setError(errorMessage(cause))
    })
    return () => { active = false }
  }, [round, navigate, setUser])

  // Long example lists can leave the word or the failure notice above the viewport.
  useEffect(() => {
    if (card || error) window.scrollTo(0, 0)
  }, [card, error])

  function drawNext() {
    setCard(undefined)
    setAnswer(false)
    setError('')
    setRound(n => n + 1)
  }

  async function rate(rating: number) {
    if (!card || saving || error) return
    setSaving(rating)
    try {
      await api.review(card.cardId, rating, Math.round(performance.now() - start.current))
      drawNext()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else if (cause instanceof ApiError && cause.code === 'LEARNING_CARD_NOT_FOUND') {
        setError('这张卡片已不可用，请结束学习并返回概览。')
      } else setError('无法确认评分是否保存。请结束学习，返回概览查看最新进度。')
    } finally {
      setSaving(undefined)
    }
  }

  const content = card?.content
  return <div className="page-content study-page">
    <div className="page-heading">
      <h1>学习</h1>
      <Button disabled={!!saving} onClick={() => navigate('/study', { replace: true })}>结束学习</Button>
    </div>
    {error && (card
      ? <Notice tone="error">{error}</Notice>
      : <ErrorPanel message={error} retryLabel="重新取卡" onRetry={drawNext} />)}
    {!content && !error && <LoadingInline label="正在取卡" />}
    {card && content && <Card className="study-word" aria-live="polite">
      <h2>{content.word}</h2>
      {(content.phonetic.bre || content.phonetic.ame) && <p>
        {content.phonetic.bre && <>英 {content.phonetic.bre} </>}
        {content.phonetic.ame && <>美 {content.phonetic.ame}</>}
      </p>}
      {answer && <section>
        {content.partOfSpeech && <h3>{content.partOfSpeech}</h3>}
        {content.targetDefinition && <strong>{content.targetDefinition}</strong>}
        {content.sourceDefinition && <p>{content.sourceDefinition}</p>}
        {!content.sourceDefinition && !content.targetDefinition && <p>暂无释义</p>}
        <ReviewHistoryButton card={card} disabled={!!saving || !!error} />
      </section>}
      <ReviewExamples key={round} card={card} answer={answer} disabled={saving !== undefined || !!error} />
      <footer>
        {!answer ? <Button type="primary" onClick={() => setAnswer(true)}>查看答案</Button>
          : ratingLabels.map((label, i) =>
            <Button key={label} danger={i === 0} type={i === 2 ? 'primary' : 'default'}
              loading={saving === i + 1} disabled={!!saving || !!error} onClick={() => rate(i + 1)}>{label}</Button>)}
      </footer>
    </Card>}
  </div>
}
