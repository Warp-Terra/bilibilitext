import { useState, useEffect } from 'react'

interface BackendInfo {
  port: number
  token: string
}

function App() {
  const [backendInfo, setBackendInfo] = useState<BackendInfo | null>(null)
  const [healthStatus, setHealthStatus] = useState<string>('checking...')

  useEffect(() => {
    window.electronAPI.getBackendInfo().then((info) => {
      setBackendInfo(info)
      checkHealth(info)
    })
  }, [])

  async function checkHealth(info: BackendInfo) {
    try {
      const res = await fetch(`http://127.0.0.1:${info.port}/health`, {
        headers: { 'X-API-Token': info.token }
      })
      const data = await res.json()
      setHealthStatus(data.status)
    } catch {
      setHealthStatus('backend unreachable')
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Bili2Text</h1>
        <p>Bilibili 视频转文字桌面应用</p>
      </header>
      <main className="app-main">
        <div className="status-card">
          <h2>系统状态</h2>
          <p>
            Backend 端口：{backendInfo?.port ?? 'loading...'}
          </p>
          <p>
            健康检查：<span className={healthStatus === 'ok' ? 'status-ok' : 'status-error'}>{healthStatus}</span>
          </p>
        </div>
      </main>
    </div>
  )
}

export default App
