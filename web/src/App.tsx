import { LoadingScreen } from './components/common/ui'
import { Layout, Menu, Tag } from 'antd'
import { AppstoreOutlined, BookOutlined, LogoutOutlined, ReadOutlined } from '@ant-design/icons'
import { useEffect } from 'react'
import { createBrowserRouter, Link, useLocation, Outlet, RouterProvider } from 'react-router-dom'
import { AuthProvider, useAuth } from './pages/auth/AuthContext'
import AuthGate from './pages/auth/AuthGate'
import LoginPage from './pages/auth/LoginPage'
import ProfileButton from './pages/auth/ProfileButton'
import './App.css'

function App() { return <AuthProvider><RouterProvider router={router} /></AuthProvider> }

function AppFrame() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const student = user?.role === 1
  const workspaceName = student ? '学生阅读' : '教师工作台'
  useEffect(() => {
    const baseTitle = document.title
    document.title = `${baseTitle} · ${workspaceName}`
    return () => { document.title = baseTitle }
  }, [workspaceName])

  return (
    <Layout className="workspace">
      <Layout.Header className="workspace-bar">
        <Link className="brand" to="/"><ReadOutlined />阅读任务</Link>
        <Menu mode="horizontal" aria-label="主导航" selectedKeys={[pathname.startsWith('/study') ? 'study' : 'classes']}
          items={[
            { key: 'classes', label: <Link to="/"><AppstoreOutlined /> 我的班级</Link> },
            ...(student ? [{ key: 'study', label: <Link to="/study"><BookOutlined /> 学习</Link> }] : []),
          ]}
        />
        <Tag color="blue">{workspaceName}</Tag>
        <ProfileButton />
        <Link to="/logout"><LogoutOutlined /> 退出登录</Link>
      </Layout.Header>
      <Layout.Content className="workspace-content"><Outlet /></Layout.Content>
    </Layout>
  )
}


const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/logout', lazy: async () => ({ Component: (await import('./pages/auth/LogoutPage')).default }) },
  {
    element: <AuthGate />,
    hydrateFallbackElement: <LoadingScreen label="正在打开页面" />,
    children: [{
      element: <AppFrame />,
      children: [
        { path: '/', lazy: async () => ({ Component: (await import('./pages/classes/HomePage')).default }) },
        { path: '/classes/:classId', lazy: async () => ({ Component: (await import('./pages/classes/ClassPage')).default }) },
        { element: <AuthGate role={1} />, children: [
          { path: '/join-class', lazy: async () => ({ Component: (await import('./pages/classes/JoinClassPage')).default }) },
          { path: '/study', lazy: async () => ({ Component: (await import('./pages/study/StudyPage')).default }) },
          { path: '/study/review', lazy: async () => ({ Component: (await import('./pages/study/ReviewSession')).default }) },
          { path: '/classes/:classId/tasks/:taskId', lazy: async () => ({ Component: (await import('./pages/reading-tasks/ReaderPage')).default }) },
        ] },
        { element: <AuthGate role={2} />, children: [
          { path: '/classes/:classId/draft', lazy: async () => ({ Component: (await import('./pages/reading-tasks/DraftEditorPage')).default }) },
          { path: '/classes/:classId/tasks/:taskId/edit', lazy: async () => ({ Component: (await import('./pages/reading-tasks/PublishedEditorPage')).default }) },
          { path: '/classes/:classId/tasks/:taskId/stats', lazy: async () => ({ Component: (await import('./pages/reading-tasks/StatsPage')).default }) },
        ] },
        { path: '*', lazy: async () => ({ Component: (await import('./pages/NotFoundPage')).default }) },
      ],
    }],
  },
])

export default App
