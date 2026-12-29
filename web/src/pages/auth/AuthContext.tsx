import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../../services/api'
import type { CurrentUser } from '../../services/api'

type AuthValue = {
  user: CurrentUser | null
  checked: boolean
  setUser: (user: CurrentUser | null) => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthContext is missing')
  return value
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [checked, setChecked] = useState(false)

  useEffect(() => {
    api.me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setChecked(true))
  }, [])

  const value = useMemo(() => ({ user, checked, setUser }), [user, checked])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
