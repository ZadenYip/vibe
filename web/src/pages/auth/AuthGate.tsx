import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { LoadingScreen, Notice } from '../../components/common/ui'

export default function AuthGate({ role }: { role?: 1 | 2 }) {
  const { user, checked } = useAuth()
  const location = useLocation()
  if (!checked) return <LoadingScreen label="正在恢复登录状态" />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (role && role !== user.role) return <Navigate to="/" replace />
  if (![1, 2].includes(user.role)) return <main className="notice-page"><Notice tone="error">此页面仅供教师和学生使用。</Notice></main>
  return <Outlet />
}
