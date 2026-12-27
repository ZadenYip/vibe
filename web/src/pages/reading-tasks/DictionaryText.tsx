import { Button, Flex, Popover, Spin, Tag } from 'antd'
import { ArrowDownOutlined, CommentOutlined, SearchOutlined } from '@ant-design/icons'
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { api, ApiError, type DictionaryLookup, type SentenceContext } from '../../services/api'
import { Notice } from '../../components/common/ui'
import SentenceQuestion from './SentenceQuestion'

type Props = {
  classId: number
  taskId: number
  content: string
  title: string
  requirements: ReactNode
  onFailure: (cause: unknown) => void
}

function sentenceContext(content: string, range: Range) {
  const raw = range.toString()
  const start = range.startOffset + raw.length - raw.trimStart().length
  const selection = raw.trim()
  const part = new Intl.Segmenter('en', { granularity: 'sentence' }).segment(content).containing(start)
  const expand = part && start + selection.length <= part.index + part.segment.length
    && Array.from(part.segment.trim()).length <= 600
  const sentence = expand ? part.segment.trim() : selection
  const offset = expand ? part.index + part.segment.length - part.segment.trimStart().length : start
  return { offset, sentence, selection, withinSentence: start - offset }
}

function WordContext({ content, range }: { content: string; range: Range }) {
  const { withinSentence, sentence, selection: word } = sentenceContext(content, range)
  if (sentence === word) return null
  const before = sentence.slice(0, withinSentence)
  const after = sentence.slice(withinSentence + word.length)
  return <blockquote className="dictionary-context" lang="en">
    {before.length > 64 && '…'}{before.slice(-64)}<mark>{word}</mark>{after.slice(0, 64)}{after.length > 64 && '…'}
  </blockquote>
}

function measure(range: Range, article: HTMLElement) {
  const rect = Array.from(range.getClientRects()).find(line => line.bottom > 0 && line.top < window.innerHeight)
  if (!rect) return
  const bounds = article.getBoundingClientRect()
  const below = rect.top < window.innerHeight - rect.bottom
  const value = range.toString().trim()
  return {
    range, value, isWord: value.length <= 128 && /^[a-zA-Z]+(?:['’-][a-zA-Z]+)*$/.test(value),
    x: rect.left + rect.width / 2 - bounds.left,
    y: rect.top - bounds.top,
    height: rect.height,
    below, buttonBelow: rect.top < 52,
    available: Math.min(560, (below ? window.innerHeight - rect.bottom : rect.top) - 32),
  }
}

type SelectionAnchor = ReturnType<typeof measure>

export default function DictionaryText({ classId, taskId, title, content, requirements, onFailure }: Props) {
  const article = useRef<HTMLElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const lemmaSection = useRef<HTMLElement>(null)
  const cursor = useRef(-1)
  const version = useRef(0)
  const [selection, setSelection] = useState<SelectionAnchor>()
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState<{ context: SentenceContext; withinSentence: number }>()
  const [entry, setEntry] = useState<DictionaryLookup | null>()
  const [message, setMessage] = useState('')
  const [states, setStates] = useState<Record<number, 'pending' | 'added'>>({})
  const word = selection?.value ?? ''

  function reset(next?: SelectionAnchor) {
    version.current++
    setOpen(false)
    setSelection(next)
  }

  function closeDictionary() {
    reset()
    document.getSelection()?.removeAllRanges()
    text.current?.focus({ preventScroll: true })
  }

  const select = useEffectEvent(() => {
    if (question) return
    const current = document.getSelection()
    const value = current?.toString().trim() ?? ''
    if (!current?.rangeCount || !article.current || !text.current?.contains(current.anchorNode)
        || !text.current.contains(current.focusNode) || !value || Array.from(value).length > 600) {
      // Interacting with the floating panel can collapse the native selection.
      if (!open && document.activeElement !== trigger.current) reset()
      return
    }
    const range = current.getRangeAt(0).cloneRange()
    cursor.current = range.startOffset
    reset(measure(range, article.current))
  })

  const reposition = useEffectEvent(() => {
    if (question || !selection || !article.current) return
    const next = measure(selection.range, article.current)
    if (next) setSelection(next)
    else reset()
  })

  const dismiss = useEffectEvent((event: KeyboardEvent | PointerEvent) => {
    if (question || !selection) return
    if (event instanceof KeyboardEvent) {
      if (event.key === 'Escape') closeDictionary()
    } else if (event.target instanceof Node && !popup.current?.contains(event.target)
        && !trigger.current?.contains(event.target)) {
      reset()
    }
  })

  useEffect(() => {
    document.addEventListener('selectionchange', select)
    document.addEventListener('keydown', dismiss)
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition)
    return () => {
      window.removeEventListener('scroll', reposition)
      window.removeEventListener('resize', reposition)
      document.removeEventListener('selectionchange', select)
      document.removeEventListener('keydown', dismiss)
      document.removeEventListener('pointerdown', dismiss)
      version.current = 0
    }
  }, [])

  function ask() {
    if (!selection) return
    const { offset, sentence, selection: selected, withinSentence } = sentenceContext(content, selection.range)
    // The DOM counts UTF-16 units, the API counts Unicode code points.
    setQuestion({ withinSentence, context: { start: Array.from(content.slice(0, offset)).length, sentence, selection: selected } })
  }

  function openSelection() {
    if (selection?.isWord) void lookup()
    else ask()
  }

  function navigateWords(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Enter' && selection && !open) {
      event.preventDefault()
      openSelection()
      return
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const node = text.current?.firstChild
    if (!node) return
    event.preventDefault()
    const words = Array.from(content.matchAll(/[a-zA-Z]+(?:['’-][a-zA-Z]+)*/g))
      .filter(match => match[0].length <= 128)
    const next = event.key === 'ArrowRight'
      ? words.find(match => match.index > cursor.current)
      : words.findLast(match => match.index < cursor.current)
    if (!next) return
    const range = new Range()
    range.setStart(node, next.index)
    range.setEnd(node, next.index + next[0].length)
    const rect = range.getBoundingClientRect()
    if (rect.top < 60 || rect.bottom > window.innerHeight - 60) {
      window.scrollBy(0, rect.top - window.innerHeight / 2)
    }
    const current = document.getSelection()
    current?.removeAllRanges()
    current?.addRange(range)
  }

  function failedAccess(error: unknown) {
    if (error instanceof ApiError && (error.status === 401 || error.code === 'READING_TASK_NOT_FOUND')) {
      reset()
      onFailure(error)
      return true
    }
    return false
  }

  async function lookup() {
    const id = ++version.current
    setOpen(true)
    setEntry(undefined)
    setMessage('')
    try {
      const result = await api.lookupWord(classId, taskId, word)
      if (id === version.current) setEntry(result)
    } catch (error) {
      if (id === version.current && !failedAccess(error)) setMessage(`暂时无法查询 ${word}，请重试。`)
    }
  }

  async function add(defId: number) {
    if (states[defId]) return
    const id = version.current
    setMessage('')
    setStates(prev => ({ ...prev, [defId]: 'pending' }))
    try {
      await api.addToLearning(classId, taskId, defId)
      // An add can finish after the student has reopened this word.
      setStates(prev => ({ ...prev, [defId]: 'added' }))
    } catch (error) {
      setStates(prev => {
        const next = { ...prev }
        delete next[defId]
        return next
      })
      if (id !== version.current || failedAccess(error)) return
      setMessage(error instanceof ApiError && error.code === 'DEFINITION_NOT_FOUND'
        ? '释义不存在，请重新查词。'
        : '暂时无法确认是否已加入，请再点一次「加入学习」。')
    }
  }

  function showLemma() {
    const section = lemmaSection.current
    if (!section) return
    section.focus({ preventScroll: true })
    section.parentElement?.scrollTo({ top: section.offsetTop - 12 })
  }

  const entries = entry?.lemmaEntry ? [entry, entry.lemmaEntry] : entry ? [entry] : []
  const dictionaryContent = open && selection && <div ref={popup} className="dictionary-popover" role="dialog" tabIndex={-1}
    aria-labelledby="dictionary-title" style={{ maxHeight: selection.available }}>
    <header>
      <h2 id="dictionary-title">{word}{entry && entry.word !== word && <> → {entry.word}</>}</h2>
      {entry?.lemmaEntry && <Button type="link" size="small" icon={<ArrowDownOutlined aria-hidden />}
        onClick={showLemma}>查看原形</Button>}
      <Button type="text" onClick={closeDictionary}>关闭</Button>
    </header>
    <div className="dictionary-body" aria-live="polite">
      <WordContext content={content} range={selection.range} />
      <Button icon={<CommentOutlined aria-hidden />} onClick={ask}>原句问答</Button>
      {message && <Notice tone="error">{message}</Notice>}
      {entry === undefined && (message
        ? <Button onClick={lookup}>重试</Button>
        : <div className="dictionary-loading"><Spin />正在查询…</div>)}
      {entry === null && <p>词典中未找到 {word}。</p>}
      {entries.map((item, i) => {
        const label = i === 0 ? '原词' : '原形'
        return <section key={item.word} className="dictionary-entry"
          ref={i === 1 ? lemmaSection : undefined} tabIndex={i === 1 ? -1 : undefined}
          aria-label={entries.length > 1 ? `${label} ${item.word}` : undefined}>
          {entries.length > 1 && <h3><Tag color={i === 1 ? 'blue' : undefined}>{label}</Tag>
            <span lang="en">{item.word}</span></h3>}
          {(item.phoneticSymbol.bre || item.phoneticSymbol.ame) && <Flex gap="medium">
            {item.phoneticSymbol.bre && <span>英 {item.phoneticSymbol.bre}</span>}
            {item.phoneticSymbol.ame && <span>美 {item.phoneticSymbol.ame}</span>}
          </Flex>}
          {item.senses.length === 0 && <p>暂无释义</p>}
          {item.senses.map((group, index) => <div className="dictionary-group"
            key={group.definitions[0]?.defId ?? `empty-${index}`}>
            {group.partOfSpeech && <strong className="dictionary-pos">{group.partOfSpeech}</strong>}
            {!group.definitions.length && <p className="dictionary-empty">暂无释义</p>}
            {group.definitions.map(({ defId, inLearning, definition, examples }) => (
              <div className="dictionary-row" key={defId}>
                <div className="dictionary-definition">
                  {definition.src && <p lang="en">{definition.src}</p>}
                  {definition.target && <p lang="zh-CN">{definition.target}</p>}
                  {!definition.src && !definition.target && <p>暂无释义</p>}
                </div>
                <Button disabled={inLearning || !!states[defId]} onClick={() => add(defId)}>
                  {inLearning || states[defId] === 'added' ? '已加入' : states[defId] ? '加入中…' : '加入学习'}
                </Button>
                {examples.length > 0 && <details>
                  <summary>例句（{examples.length}）</summary>
                  <ol className="dictionary-examples">
                    {examples.map(({ src, target }, i) => <li key={i}>
                      <p lang="en">{src}</p>
                      {target && <p lang="zh-CN">{target}</p>}
                    </li>)}
                  </ol>
                </details>}
              </div>
            ))}
          </div>)}
        </section>
      })}
    </div>
  </div>

  return <>
    {question && <SentenceQuestion {...question} classId={classId} taskId={taskId}
      onFailure={onFailure} onClose={() => {
        setQuestion(undefined)
        if (!open) closeDictionary()
      }} />}
    <article ref={article}>
      <h1>{title}</h1>
      <div ref={text} className="reader-text" tabIndex={0} aria-describedby="dictionary-help"
        onKeyDown={navigateWords}>{content}</div>
      {selection && !question && <span className="dictionary-anchor" style={{
        left: open ? selection.x : `clamp(64px, ${selection.x}px, 100% - 64px)`,
        top: selection.y, height: selection.height,
      }}>
        {open ? <Popover open content={dictionaryContent} placement={selection.below ? 'bottom' : 'top'}
          trigger="click" styles={{ root: { paddingInline: 16 }, container: { padding: 0 } }}
          afterOpenChange={visible => {
            if (visible && !popup.current?.contains(document.activeElement)) popup.current?.focus({ preventScroll: true })
          }}>
          <span className="dictionary-target" aria-hidden="true" />
        </Popover> : <Button ref={trigger} type="primary"
          icon={selection.isWord ? <SearchOutlined aria-hidden /> : <CommentOutlined aria-hidden />}
          className="dictionary-trigger" aria-haspopup="dialog" data-below={selection.buttonBelow}
          onMouseDown={event => event.preventDefault()} onClick={openSelection}>
          {selection.isWord ? '查词典' : '原句问答'}
        </Button>}
      </span>}
    </article>
    <aside className="reader-side">
      {requirements}
      <p id="dictionary-help" className="dictionary-hint">
        选中英文单词可查词典，也可从词典中提问。选中短语或句子（最多 600 字）可直接打开「原句问答」。
        聚焦正文后用 ← → 选词，按 Enter 打开，按 Esc 关闭。
      </p>
    </aside>
  </>
}
