import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { createBackendClient, pollTaskWithUpdates, PROVIDER_MODELS, type BackendInfo, type AppConfig, type ProviderConfig, type BackendClient, type HealthResponse, type TranscriptionTask } from './api'

type Page = 'loading' | 'welcome' | 'language' | 'engine' | 'volcengine' | 'data' | 'done' | 'main'

function App() {
  const [backendInfo, setBackendInfo] = useState<BackendInfo | null>(null)
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [page, setPage] = useState<Page>('loading')
  const [loading, setLoading] = useState(true)
  const clientRef = useRef<BackendClient | null>(null)

  useEffect(() => {
    let retries = 0
    const maxRetries = 30

    async function tryConnect() {
      try {
        const info = await window.electronAPI.getBackendInfo()
        const client = createBackendClient(info)
        clientRef.current = client

        await client.get('/health')
        const cfg = await client.get('/api/config') as AppConfig

        setBackendInfo(info)
        setConfig(cfg)
        setPage(cfg.is_configured ? 'main' : 'welcome')
        setLoading(false)
      } catch {
        retries++
        if (retries < maxRetries) {
          setTimeout(tryConnect, 800)
        } else {
          setLoading(false)
          setPage('loading')
        }
      }
    }
    tryConnect()
  }, [])

  const saveConfig = useCallback(
    async (update: Record<string, unknown>) => {
      const client = clientRef.current
      if (!client) throw new Error('Backend not connected')
      const result = await client.put('/api/config', update)
      return result as AppConfig
    },
    []
  )

  if (loading) {
    return (
      <div className="app">
        <div className="loading-screen">
          <div className="loading-spinner" />
          <p>正在启动 Bili2Text...</p>
        </div>
      </div>
    )
  }

  if (page === 'loading' && !loading) {
    return (
      <div className="app">
        <div className="error-screen">
          <h2>无法连接到后端服务</h2>
          <p>请确保 Python 后端已正确安装和启动。</p>
        </div>
      </div>
    )
  }

  if (page !== 'main') {
    return (
      <Wizard
        config={config}
        saveConfig={saveConfig}
        onComplete={() => setPage('main')}
      />
    )
  }

  return <Home config={config} backendInfo={backendInfo} />
}

interface WizardProps {
  config: AppConfig | null
  saveConfig: (update: Record<string, unknown>) => Promise<AppConfig>
  onComplete: () => void
}

function Wizard({ config, saveConfig, onComplete }: WizardProps) {
  const [step, setStep] = useState(0)
  const [language, setLanguage] = useState('zh-CN')
  const [providers, setProviders] = useState<string[]>(['volcengine', 'whisper'])
  const [volcApiKey, setVolcApiKey] = useState('')
  const [volcAppKey, setVolcAppKey] = useState('')
  const [volcAccessKey, setVolcAccessKey] = useState('')
  const [volcResourceId, setVolcResourceId] = useState('')

  const steps = [
    { id: 'welcome', title: '欢迎使用 Bili2Text' },
    { id: 'language', title: '选择语言' },
    { id: 'engine', title: '选择转写引擎' },
    { id: 'volcengine', title: '火山引擎配置' },
    { id: 'data', title: '数据目录' },
    { id: 'done', title: '准备就绪' }
  ]

  const filteredSteps = providers.includes('volcengine')
    ? steps
    : steps.filter((s) => s.id !== 'volcengine')

  async function handleNext() {
    if (step < filteredSteps.length - 1) {
      setStep(step + 1)
    } else {
      const providersConfigs: ProviderConfig[] = providers.map((name) => ({
        name,
        model: 'tiny',
        enabled: true,
        api_key: name === 'volcengine' ? volcApiKey : '',
        app_key: name === 'volcengine' ? volcAppKey : '',
        access_key: name === 'volcengine' ? volcAccessKey : '',
        resource_id: name === 'volcengine' ? volcResourceId : '',
      }))
      await saveConfig({
        language,
        providers: providersConfigs,
        default_provider: providers[0] || '',
        default_model: 'tiny',
        is_configured: true,
      })
      onComplete()
    }
  }

  function toggleProvider(provider: string) {
    setProviders((prev) =>
      prev.includes(provider)
        ? prev.filter((p) => p !== provider)
        : [...prev, provider]
    )
  }

  function renderStep() {
    const stepId = filteredSteps[step].id

    switch (stepId) {
      case 'welcome':
        return (
          <div className="wizard-step">
            <h2>欢迎使用 Bili2Text</h2>
            <p className="wizard-desc">
              Bili2Text 是一款将 Bilibili 视频转文字的桌面工具。
              支持本地引擎和云端服务，数据保存在程序目录下，免安装绿色运行。
            </p>
            <p className="wizard-desc">
              接下来将引导您完成首次设置，只需几步即可开始使用。
            </p>
          </div>
        )

      case 'language':
        return (
          <div className="wizard-step">
            <h2>选择界面语言</h2>
            <div className="wizard-options">
              <label className={`wizard-option ${language === 'zh-CN' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="language"
                  value="zh-CN"
                  checked={language === 'zh-CN'}
                  onChange={() => setLanguage('zh-CN')}
                />
                <span>简体中文</span>
              </label>
              <label className={`wizard-option ${language === 'en-US' ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="language"
                  value="en-US"
                  checked={language === 'en-US'}
                  onChange={() => setLanguage('en-US')}
                />
                <span>English</span>
              </label>
            </div>
          </div>
        )

      case 'engine':
        return (
          <div className="wizard-step">
            <h2>选择转写引擎</h2>
            <p className="wizard-desc">选择您想要使用的转写方式，可以多选：</p>
            <div className="wizard-options">
              <label className={`wizard-option ${providers.includes('volcengine') ? 'selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={providers.includes('volcengine')}
                  onChange={() => toggleProvider('volcengine')}
                />
                <div>
                  <strong>火山引擎（云端）</strong>
                  <p>字节跳动商用语音识别，准确率高，需要 API Key 和联网</p>
                </div>
              </label>
              <label className={`wizard-option ${providers.includes('whisper') ? 'selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={providers.includes('whisper')}
                  onChange={() => toggleProvider('whisper')}
                />
                <div>
                  <strong>Whisper（本地）</strong>
                  <p>OpenAI 开源语音识别，完全离线，需下载模型文件</p>
                </div>
              </label>
            </div>
            {providers.length === 0 && (
              <p className="wizard-error">请至少选择一个引擎</p>
            )}
          </div>
        )

      case 'volcengine':
        return (
          <div className="wizard-step">
            <h2>火山引擎配置</h2>
            <p className="wizard-desc">请填写您的火山引擎 API 凭证：</p>
            <div className="wizard-form">
              <label>
                API Key
                <input
                  type="password"
                  value={volcApiKey}
                  onChange={(e) => setVolcApiKey(e.target.value)}
                  placeholder="请输入 API Key"
                />
              </label>
              <label>
                App Key
                <input
                  type="password"
                  value={volcAppKey}
                  onChange={(e) => setVolcAppKey(e.target.value)}
                  placeholder="请输入 App Key"
                />
              </label>
              <label>
                Access Key
                <input
                  type="password"
                  value={volcAccessKey}
                  onChange={(e) => setVolcAccessKey(e.target.value)}
                  placeholder="请输入 Access Key"
                />
              </label>
              <label>
                Resource ID
                <input
                  type="text"
                  value={volcResourceId}
                  onChange={(e) => setVolcResourceId(e.target.value)}
                  placeholder="请输入 Resource ID"
                />
              </label>
            </div>
            <p className="wizard-hint">稍后可在设置中修改这些内容。</p>
          </div>
        )

      case 'data':
        return (
          <div className="wizard-step">
            <h2>数据目录</h2>
            <p className="wizard-desc">
              所有转写结果、日志和配置文件将保存在程序目录下的 <code>data/</code> 文件夹中。
              您可以整体移动程序文件夹，所有数据都会跟随。
            </p>
            <p className="wizard-desc">
              当前数据目录：<code>{config?.data_dir || '(自动检测)'}</code>
            </p>
          </div>
        )

      case 'done':
        return (
          <div className="wizard-step">
            <h2>设置完成</h2>
            <p className="wizard-desc">
              您已选择：
            </p>
            <ul className="wizard-summary">
              <li>语言：{language === 'zh-CN' ? '简体中文' : 'English'}</li>
              <li>引擎：{providers.join(', ')}</li>
              {providers.includes('volcengine') && <li>火山引擎 API：已配置</li>}
            </ul>
            <p className="wizard-desc">点击"开始使用"进入主界面。</p>
          </div>
        )

      default:
        return null
    }
  }

  const stepId = () => filteredSteps[step].id

  return (
    <div className="app wizard-app">
      <div className="wizard-container">
        <div className="wizard-progress">
          {filteredSteps.map((s, i) => (
            <div
              key={s.id}
              className={`wizard-dot ${i === step ? 'active' : ''} ${i < step ? 'done' : ''}`}
            />
          ))}
        </div>
        <div className="wizard-content">{renderStep()}</div>
        <div className="wizard-actions">
          {step > 0 && (
            <button className="wizard-btn secondary" onClick={() => setStep(step - 1)}>
              上一步
            </button>
          )}
          <button
            className="wizard-btn primary"
            onClick={handleNext}
            disabled={stepId() === 'engine' && providers.length === 0}
          >
            {step < filteredSteps.length - 1 ? '下一步' : '开始使用'}
          </button>
        </div>
      </div>
    </div>
  )
}

interface HomeProps {
  config: AppConfig | null
  backendInfo: BackendInfo | null
}

function Home({ config, backendInfo }: HomeProps) {
  const [source, setSource] = useState('')
  const [provider, setProvider] = useState(config?.default_provider || 'fake')
  const [model, setModel] = useState(config?.default_model || 'tiny')
  const [task, setTask] = useState<TranscriptionTask | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [backendError, setBackendError] = useState('')
  const [sourceError, setSourceError] = useState('')
  const [copyLabel, setCopyLabel] = useState('复制文本')
  const [health, setHealth] = useState<HealthResponse | null>(null)

  useEffect(() => {
    if (!backendInfo) return
    const client = createBackendClient(backendInfo)
    client.getHealth().then(setHealth).catch(() => {})
  }, [backendInfo])

  const allProviders = useMemo(() => {
    const fromConfig = config?.providers ?? []
    const hasFake = fromConfig.some((p) => p.name === 'fake')
    if (hasFake) return fromConfig
    return [...fromConfig, { name: 'fake', model: 'tiny', enabled: true, api_key: '', app_key: '', access_key: '', resource_id: '' } as ProviderConfig]
  }, [config])

  async function handleSubmit() {
    setSourceError('')
    setBackendError('')
    setTask(null)
    setCopyLabel('复制文本')

    if (!source.trim()) {
      setSourceError('请输入视频链接或文件路径')
      return
    }
    if (!backendInfo) {
      setBackendError('后端服务未连接')
      return
    }

    setIsSubmitting(true)
    try {
      const client = createBackendClient(backendInfo)
      const res = await client.post('/api/tasks/transcribe', {
        source: source.trim(),
        provider,
        model,
      }) as { task_id: string; status: string }

      await pollTaskWithUpdates(client, res.task_id, (updated) => {
        setTask(updated)
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setBackendError(msg)
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleCopyResult() {
    if (task?.result_text) {
      try {
        await navigator.clipboard.writeText(task.result_text)
        setCopyLabel('已复制')
        setTimeout(() => setCopyLabel('复制文本'), 2000)
      } catch {
        // clipboard may not be available
      }
    }
  }

  const statusLabel: Record<string, string> = {
    queued: '排队中',
    running: '运行中',
    completed: '已完成',
    failed: '失败',
  }

  const stageLabel: Record<string, string> = {
    queued: '排队中',
    preparing: '准备中',
    downloading: '下载中',
    extracting_audio: '提取音频',
    transcribing: '识别语音',
    writing_outputs: '保存结果',
    indexing: '更新索引',
    completed: '已完成',
    failed: '失败',
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Bili2Text</h1>
        <p>Bilibili 视频转文字</p>
      </header>
      <main className="app-main">
        <div className="home-card">
          <h2>转写视频</h2>
          <p>粘贴 Bilibili 链接或本地文件路径开始转写。</p>

          <div className="input-area">
            <textarea
              className="source-input"
              placeholder="在此粘贴 Bilibili 视频链接，每行一个..."
              rows={3}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              disabled={isSubmitting}
            />
            {sourceError && <div className="task-error">{sourceError}</div>}
          </div>

          <div className="task-form-row">
            <label>
              引擎
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                disabled={isSubmitting}
              >
                {allProviders.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}{p.enabled ? '' : '（未配置）'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              模型
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                disabled={isSubmitting}
              >
                {(PROVIDER_MODELS[provider] || []).map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </label>
          </div>

          {health && provider === 'whisper' && !health.whisper_available && (
            <p className="readiness-hint">Whisper 未安装，请运行 uv sync --extra whisper</p>
          )}
          {health && provider === 'volcengine' && (
            <p className="readiness-hint readiness-hint--disabled">火山引擎将在后续版本支持，请选择其他引擎</p>
          )}
          {health && /\.(mp4|mkv|webm|flv|avi|mov|wmv)$/i.test(source.trim()) && !health.ffmpeg_available && (
            <p className="readiness-hint">未检测到 ffmpeg，无法提取音频</p>
          )}

          <div className="home-actions">
            <button
              className="wizard-btn primary"
              onClick={handleSubmit}
              disabled={isSubmitting || provider === 'volcengine'}
            >
              {isSubmitting ? '转写中...' : '开始转写'}
            </button>
          </div>

          {backendError && <div className="task-error">{backendError}</div>}

          {task && task.status === 'running' && (
            <div className="task-progress-bar">
              <div
                className={`task-progress-fill ${task.indeterminate ? 'task-progress-fill--indeterminate' : ''}`}
                style={{ width: task.indeterminate ? undefined : `${(task.progress * 100).toFixed(0)}%` }}
              />
            </div>
          )}

          {task && (
            <div className="task-section">
              <div className={`task-status task-status--${task.status === 'running' ? 'transcribing' : task.status}`}>
                <span className="status-badge">{statusLabel[task.status] || task.status}</span>
                {task.message && <span className="status-message">{task.message}</span>}
              </div>

              {task.stage && (
                <div className="task-stage">{stageLabel[task.stage] || task.stage}</div>
              )}

              {task.id && <p className="task-path">任务 ID：{task.id}</p>}

              {task.status === 'completed' && task.result_text && (
                <div className="task-result-wrap">
                  <pre className="task-result">{task.result_text}</pre>
                  <button className="task-copy-btn wizard-btn primary" onClick={handleCopyResult}>
                    {copyLabel}
                  </button>
                </div>
              )}

              {task.status === 'completed' && !task.result_text && (
                <p className="task-path">转写结果为空</p>
              )}

              {task.status === 'completed' && task.result_path && (
                <p className="task-path">文件路径：{task.result_path}</p>
              )}

              {task.status === 'failed' && task.error_message && (
                <div className="task-error">{task.error_message}</div>
              )}
            </div>
          )}

          <p className="home-hint">
            当前引擎：{provider || '未选择'} | 模型：{model || '默认'}
          </p>
        </div>
      </main>
    </div>
  )
}

export default App
