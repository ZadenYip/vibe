import { Button, Flex, Input, Modal, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { Notice } from '../../components/common/ui'
import { api, ApiError, type SentenceContext } from '../../services/api'

type Props = {
  classId: number
  taskId: number
  context: SentenceContext
  onClose: () => void
  onFailure: (error: ApiError) => void
}

export default function SentenceQuestion({ classId, taskId, context, onClose, onFailure }: Props) {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function send() {
    if (request.current || !question.trim()) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setAnswer('')
    setError('')
    try {
      const result = await api.askSentence(classId, taskId, { ...context, question: question.trim() }, controller.signal)
      if (!controller.signal.aborted) setAnswer(result.answer)
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof ApiError && (cause.status === 401 || cause.code === 'READING_TASK_NOT_FOUND')) {
        onFailure(cause)
      } else if (cause instanceof ApiError && [409, 429, 503].includes(cause.status)) {
        setError(cause.message)
      } else {
        setError('暂时无法获取回答，请稍后重试。你仍可查词和加入学习。')
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <Modal open title="原句问答" footer={null} onCancel={onClose} width={560}
    focusable={{ focusTriggerAfterClose: false }}>
    <Flex vertical gap={16} className="sentence-question">
      <blockquote className="dictionary-context" lang="en">{context.sentence}</blockquote>
      <label className="form-field">
        <span>你的问题</span>
        <Input.TextArea autoFocus rows={3} maxLength={300} readOnly={busy} value={question}
          placeholder={context.selection.length <= 24
            ? `例如，“${context.selection}”在这里是什么意思？`
            : '例如，这句话的主语和谓语分别是什么？'}
          onChange={event => { setQuestion(event.target.value); setAnswer(''); setError('') }}
          onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void send()
            }
          }} />
      </label>
      <Typography.Text type="secondary">
        发送时会将问题、所选文字、原句及前后各最多 120 字交给 AI。请勿填写个人信息，回答仅供参考。
      </Typography.Text>
      <Flex justify="end" gap={12} wrap>
        <Button onClick={onClose}>关闭问答</Button>
        <Button type="primary" loading={busy} disabled={!question.trim()} onClick={send}>
          {busy ? '正在回答' : '发送问题'}
        </Button>
      </Flex>
      {error && <Notice tone="error">{error}</Notice>}
      {answer && <div role="status" className="sentence-answer"><strong>AI 回答</strong>{answer}</div>}
    </Flex>
  </Modal>
}
