import { Input } from 'antd'
import type { DraftFields } from '../../pages/reading-tasks/types'

export function DraftFieldsForm({ fields, updateField }: { fields: DraftFields; updateField: <K extends keyof DraftFields>(key: K, value: DraftFields[K]) => void }) {
  return (
    <div className="editor-layout">
      <section className="editor-main">
        <label className="editor-field"><span className="editor-label">任务标题 <span>{fields.title.length} / 50</span></span><Input className="title-input" maxLength={50} value={fields.title} onChange={(event) => updateField('title', event.target.value)} placeholder="为这次阅读写一个标题" /></label>
        <label className="editor-field"><span className="editor-label">阅读正文 <span>{fields.content.length.toLocaleString()} / 5,000</span></span><Input.TextArea className="content-input" maxLength={5000} value={fields.content} onChange={(event) => updateField('content', event.target.value)} placeholder="粘贴或输入阅读材料，段落和换行会保留。" rows={18} /></label>
        <label className="editor-field">
          <span className="editor-label">阅读要求 <span>可选</span></span>
          <Input.TextArea className="requirements-input" value={fields.requirements} onChange={(event) => updateField('requirements', event.target.value)} placeholder="例如：标记不熟悉的词语，并准备一个讨论问题。" rows={4} />
        </label>
      </section>
      <p className="editor-note">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeLinecap="round">
          <circle cx="10" cy="10" r="7.5" />
          <path d="M10 9.5V14M10 6.5v.25" strokeWidth="1.5" />
        </svg>
        标题最多 50 字，正文最多 5,000 字。标题和正文均需填写才能发布。
      </p>
    </div>
  )
}
