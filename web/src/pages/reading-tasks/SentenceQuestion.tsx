import { ArrowUpOutlined, BulbOutlined, CommentOutlined, PartitionOutlined, ReadOutlined, TranslationOutlined } from '@ant-design/icons'
import { Button, Flex, Input, Modal, Spin } from 'antd'
import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import { Notice } from '../../components/common/ui'
import { api, ApiError, type SentenceContext, type SentenceTurn } from '../../services/api'
import './SentenceQuestion.css'

type Props = {
  classId: number
  taskId: number
  context: SentenceContext
  withinSentence: number
  onClose: () => void
  onFailure: (error: ApiError) => void
}

// Keep text formatting without rendering remote images, active links or raw HTML.
const formatting = ['p', 'strong', 'em', 'ul', 'ol', 'li', 'br', 'blockquote', 'code', 'pre', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6']

function Exchange({ question, answer }: { question: string; answer?: string }) {
  return <div className="sentence-turn">
    <div className="sentence-user" aria-label="我的问题">{question}</div>
    <div className="sentence-reply">
      <span className="sentence-avatar" aria-hidden>AI</span>
      {answer ? <div className="sentence-answer">
        <Markdown allowedElements={formatting} unwrapDisallowed>{answer}</Markdown>
      </div> : <Flex gap={8} align="center"><Spin size="small" />正在回答…</Flex>}
    </div>
  </div>
}

export default function SentenceQuestion({ classId, taskId, context, withinSentence, onClose, onFailure }: Props) {
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<SentenceTurn[]>([])
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const messages = useRef<HTMLDivElement>(null)
  const input = useRef<React.ComponentRef<typeof Input.TextArea>>(null)
  const { sentence, selection } = context
  const busy = !!pending

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const log = messages.current
    if (!log) return
    const latest = log.lastElementChild
    if (!latest) return
    // Keep the beginning of a long reply in view without scrolling the article.
    const target = latest.querySelector('.sentence-reply') ?? latest
    const top = target.getBoundingClientRect().top - log.getBoundingClientRect().top
    log.scrollTop = Math.min(log.scrollHeight - log.clientHeight, log.scrollTop + top)
  }, [pending, turns, error])

  async function send() {
    const question = draft.trim()
    if (request.current || !question) return
    const controller = new AbortController()
    request.current = controller
    setPending(question)
    setDraft('')
    setError('')
    try {
      const history = turns.slice(-4).map(turn => ({
        question: turn.question, answer: Array.from(turn.answer).slice(0, 1500).join(''),
      }))
      const result = await api.askSentence(classId, taskId, {
        ...context, question, ...(history.length ? { history } : {}),
      }, controller.signal)
      if (!controller.signal.aborted) setTurns(prev => [...prev, { question, answer: result.answer }])
    } catch (cause) {
      if (controller.signal.aborted) return
      setDraft(question)
      if (cause instanceof ApiError && (cause.status === 401 || cause.code === 'READING_TASK_NOT_FOUND')) {
        onFailure(cause)
      } else if (cause instanceof ApiError && [409, 429, 503].includes(cause.status)) {
        setError(cause.message)
      } else {
        setError('暂时无法获取回答，请稍后重试。你仍可查词和加入学习。')
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) {
        setPending('')
        input.current?.focus({ preventScroll: true })
      }
    }
  }

  function suggest(value: string) {
    setDraft(value)
    setError('')
    input.current?.focus({ cursor: 'end', preventScroll: true })
  }

  return <Modal open centered footer={null} onCancel={onClose} width={680}
    title={<Flex align="center" gap={8}><CommentOutlined aria-hidden />原句问答</Flex>}
    className="sentence-modal" closable={{ 'aria-label': '关闭问答' }}
    focusable={{ focusTriggerAfterClose: false }}>
    <div className="sentence-question">
      <blockquote className="sentence-source" lang="en">
        {sentence.slice(0, withinSentence)}<mark>{selection}</mark>{sentence.slice(withinSentence + selection.length)}
      </blockquote>
      <div className="sentence-messages" role="log" aria-label="本次问答" ref={messages} tabIndex={0}>
        {!turns.length && !busy && <div className="sentence-welcome">
          <ReadOutlined aria-hidden />
          <strong>想了解这句话的哪一部分？</strong>
          <Flex justify="center" wrap gap={8}>
            <Button shape="round" icon={<BulbOutlined aria-hidden />}
              onClick={() => suggest(selection.length <= 24 ? `“${selection}”在这里是什么意思？` : '请解释选中部分的含义。')}>解释含义</Button>
            <Button shape="round" icon={<PartitionOutlined aria-hidden />}
              onClick={() => suggest('这句话的主干是什么？请拆解句子结构。')}>分析句子结构</Button>
            <Button shape="round" icon={<TranslationOutlined aria-hidden />}
              onClick={() => suggest('请翻译整句，并解释关键表达。')}>翻译整句</Button>
          </Flex>
        </div>}
        {turns.map((turn, index) => <Exchange key={index} {...turn} />)}
        {busy && <Exchange question={pending} />}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="sentence-composer">
        <Input.TextArea ref={input} autoFocus variant="borderless" aria-label="你的问题"
          autoSize={{ minRows: 1, maxRows: 4 }} maxLength={300} readOnly={busy} value={draft}
          placeholder={busy ? '正在回答…' : turns.length ? '继续追问这句话…' : '输入你的问题…'}
          onChange={event => { setDraft(event.target.value); setError('') }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void send()
            }
          }} />
        <Flex justify="space-between" align="center" gap={8}>
          <span className="sentence-hint">Enter 发送 · Shift + Enter 换行</span>
          <Button type="primary" shape="circle" aria-label="发送问题" icon={<ArrowUpOutlined aria-hidden />}
            loading={busy} disabled={busy || !draft.trim()} onClick={send} />
        </Flex>
      </div>
      <div className="sentence-privacy">关闭即清空。AI 会收到原句、前后各最多 120 字及最近 4 轮问答，请勿输入个人信息。</div>
    </div>
  </Modal>
}
