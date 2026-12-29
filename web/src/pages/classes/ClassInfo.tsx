import { InfoCircleOutlined } from '@ant-design/icons'
import { Button, Descriptions, Modal } from 'antd'
import { useState } from 'react'
import type { ClassRoom } from '../../services/api'

type Props = {
  classroom: ClassRoom & { member_count: number }
  newSenseCount?: number
}

export default function ClassInfo({ classroom, newSenseCount }: Props) {
  const [open, setOpen] = useState(false)
  return <>
    <Button icon={<InfoCircleOutlined aria-hidden />} onClick={() => setOpen(true)}>班级信息</Button>
    <Modal title="班级信息" open={open} onCancel={() => setOpen(false)} footer={null}>
      <Descriptions column={1} colon={false} styles={{
        label: { width: 88 }, content: { overflowWrap: 'anywhere' },
      }} items={[
        { key: 'name', label: '班级名称', children: classroom.name },
        { key: 'description', label: '班级说明', children: classroom.description || '暂无说明' },
        { key: 'members', label: '在班学生', children: `${classroom.member_count} 人` },
        ...(newSenseCount == null ? [] : [
          { key: 'study', label: '我的学习', children: `累计新增 ${newSenseCount} 个释义` },
        ]),
      ]} />
    </Modal>
  </>
}
