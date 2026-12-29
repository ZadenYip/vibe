import { Alert, Badge, Button, Modal, Pagination as AntPagination, Spin } from 'antd'
import type { ReactNode } from 'react'

export function Notice({ tone, children }: { tone: 'error' | 'success' | 'info'; children: ReactNode }) {
  return <Alert type={tone} title={children} showIcon role={tone === 'error' ? 'alert' : 'status'} />
}

export function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (page: number) => void }) {
  return <AntPagination align="center" hideOnSinglePage showSizeChanger={false}
    current={page} total={totalPages} pageSize={1} onChange={onChange} />
}

export function SaveIndicator({ saving, error, dirty }: { saving: boolean; error: string; dirty: boolean }) {
  if (saving) return <Badge status="processing" text="正在保存" />
  if (error) return <Badge status="error" text="保存失败" />
  if (dirty) return <Badge status="warning" text="待保存" />
  return <Badge status="success" text="已保存" />
}

export function ConfirmDialog({ title, description, confirmLabel, disabled, onCancel, onConfirm }: { title: string; description: string; confirmLabel: string; disabled: boolean; onCancel: () => void; onConfirm: () => void }) {
  return <Modal open centered title={title} okText={confirmLabel} confirmLoading={disabled}
    cancelButtonProps={{ disabled }} onCancel={() => { if (!disabled) onCancel() }}
    onOk={onConfirm}>{description}</Modal>
}

export function LoadingScreen({ label }: { label: string }) {
  return <div className="loading-screen"><LoadingInline label={label} /></div>
}

export function LoadingInline({ label }: { label: string }) {
  return <div className="loading-inline" role="status"><Spin />{label}</div>
}

export function ErrorPanel({ message, onRetry, retryLabel = '重试' }: { message: string; onRetry: () => void; retryLabel?: string }) {
  return <Alert type="error" showIcon title={message} action={<Button onClick={onRetry}>{retryLabel}</Button>} />
}
