import { Button, Flex, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { useEffect, useRef, useState } from 'react'
import { Notice } from '../../components/common/ui'
import { api, ApiError, type GeneratedExample, type StudyCard } from '../../services/api'

function Highlight({ sentence, targetForm }: GeneratedExample) {
  const token = Array.from(sentence.matchAll(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g))
    .find(match => match[0] === targetForm)
  if (!token) return sentence
  return <>{sentence.slice(0, token.index)}<mark>{targetForm}</mark>{sentence.slice(token.index + targetForm.length)}</>
}

function highlightTranslation({ translation, targetTranslation }: GeneratedExample, definition: string | null) {
  // Older batches have no alignment. Only use an unambiguous match from this card's sense.
  const candidates = targetTranslation ? [targetTranslation] : (definition ?? '').split(/[，,；;、]/)
  const matches = candidates.map(word => word.trim()).filter(word => word && translation.includes(word))
  if (matches.length !== 1) return translation
  const [word] = matches
  const start = translation.indexOf(word)
  if (start !== translation.lastIndexOf(word)) return translation
  return <>{translation.slice(0, start)}<mark>{word}</mark>{translation.slice(start + word.length)}</>
}

type Props = { card: StudyCard; answer: boolean; disabled: boolean }

export default function ReviewExamples({ card, answer, disabled }: Props) {
  const { contexts, canGenerate, targetDefinition } = card.content
  const [items, setItems] = useState(card.content.generatedExamples)
  const [expanded, setExpanded] = useState(false)
  const [dictionary, setDictionary] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const generated = items.length > 0

  async function generate() {
    if (pending.current || disabled) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const result = await api.generateExamples(card.cardId, generated, controller.signal)
      if (controller.signal.aborted) return
      setItems(result.generatedExamples)
      setExpanded(false)
    } catch (cause) {
      if (controller.signal.aborted) return
      setError(cause instanceof ApiError && [401, 404, 409, 429, 503].includes(cause.status)
        ? cause.message : '暂时无法生成例句，仍可继续评分。')
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  if (!generated && !contexts.length && !(answer && canGenerate)) return null
  const showDictionary = !generated || (answer && dictionary)
  return <div className="study-examples">
    {generated && <div>
      <Typography.Text type="secondary" className="example-label">AI 简单例句</Typography.Text>
      <Flex vertical gap={12}>
        {items.slice(0, answer && expanded ? items.length : 1).map(item =>
          <div key={item.sentence}>
            <div lang="en" className="example-english"><Highlight {...item} /></div>
            {answer && <p lang="zh-CN">{highlightTranslation(item, targetDefinition)}</p>}
          </div>)}
      </Flex>
    </div>}
    {showDictionary && contexts.length > 0 && <div>
      {generated && <Typography.Text type="secondary" className="example-label">词典例句</Typography.Text>}
      <Flex vertical gap={12}>
        {contexts.slice(0, generated || expanded ? contexts.length : 3).map((context, i) =>
          <div key={i}><div lang="en">{context.text}</div>{answer && context.translation && <p>{context.translation}</p>}</div>)}
      </Flex>
    </div>}
    {(generated ? answer : contexts.length > 3 || (answer && canGenerate)) && <Flex gap={12} wrap>
      {(generated || contexts.length > 3) && <Button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? '收起例句' : '查看更多例句'}
      </Button>}
      {generated && contexts.length > 0 && <Button aria-expanded={dictionary} onClick={() => setDictionary(!dictionary)}>
        {dictionary ? '收起词典例句' : '查看词典例句'}
      </Button>}
      {answer && canGenerate && <Button icon={<ReloadOutlined aria-hidden />} disabled={disabled}
        onClick={generate} loading={busy}>
        {busy ? '正在生成' : generated ? '重新生成例句' : '生成简单例句'}
      </Button>}
    </Flex>}
    {error && <Notice tone="error">{error}</Notice>}
  </div>
}
