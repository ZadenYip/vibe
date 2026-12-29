import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, errorMessage } from '../../services/api'
import { useAuth } from './AuthContext'
import { LoadingScreen, Notice } from '../../components/common/ui'

export default function LogoutPage() {
  const { setUser } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    api.logout().then(() => {
      if (cancelled) return
      setUser(null)
      navigate('/login', { replace: true })
    }).catch((caught) => {
      if (!cancelled) setError(errorMessage(caught))
    })
    return () => { cancelled = true }
  }, [navigate, setUser])

  if (error) return <main className="notice-page"><Notice tone="error">{error}</Notice><Link className="action-link" to="/">返回工作台</Link></main>
  return <main className="login-page"><LoadingScreen label="正在安全退出" /></main>
}
