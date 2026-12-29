import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return <main className="page-content"><div className="empty-state"><h1>页面不存在</h1><p>返回班级列表继续管理阅读任务。</p><Link className="action-link" to="/">返回首页</Link></div></main>
}
