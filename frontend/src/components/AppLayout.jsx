import { useLayoutEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import MobileNavigation from './MobileNavigation.jsx'
import Sidebar from './Sidebar.jsx'
import '../styles/application.css'


function AppLayout() {
  const { pathname, search, hash } = useLocation()
  const focused = /^\/programs\/(new|import|[^/]+\/(edit|share))$/.test(pathname)
    || (pathname === '/settings' && (search || hash))
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return (
    <div className={focused ? "app-layout focus-layout" : "app-layout"}>
      <Sidebar />
      <div className="app-content">
        <Outlet />
      </div>
      {!focused && <MobileNavigation />}
    </div>
  )
}

export default AppLayout
