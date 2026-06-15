export interface BackendInfo {
  port: number
  token: string
}

export interface ProviderConfig {
  name: string
  model: string
  enabled: boolean
  api_key: string
  app_key: string
  access_key: string
  resource_id: string
}

export interface AppConfig {
  language: string
  default_provider: string
  default_model: string
  data_dir: string
  is_configured: boolean
  providers: ProviderConfig[]
}

export interface TranscriptionTask {
  id: string
  source: string
  provider: string
  model: string
  status: string
  stage: string
  progress: number
  message: string
  indeterminate: boolean
  result_text: string
  result_path: string
  error_message: string
}

export interface TranscribePayload {
  source: string
  provider: string
  model: string
}

export const PROVIDER_MODELS: Record<string, string[]> = {
  fake: ['fake'],
  whisper: ['tiny', 'base', 'small', 'medium', 'large'],
  volcengine: ['bigmodel'],
}

export interface HealthResponse {
  status: string
  version: string
  ffmpeg_available: boolean
  whisper_available: boolean
}

export interface CreateTaskResponse {
  task_id: string
  status: string
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

export interface BackendClient {
  get: (path: string) => Promise<unknown>
  post: (path: string, body: unknown) => Promise<unknown>
  put: (path: string, body: unknown) => Promise<unknown>
  getHealth: () => Promise<HealthResponse>
}

export function createBackendClient(info: BackendInfo, fetcher?: FetchFn): BackendClient {
  const f = fetcher ?? ((url, init) => fetch(url, init))
  const baseURL = `http://127.0.0.1:${info.port}`

  async function request(method: string, path: string, body?: unknown): Promise<unknown> {
    const init: RequestInit = {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Token': info.token,
      },
    }
    if (body !== undefined) {
      init.body = JSON.stringify(body)
    }

    let res: Response
    try {
      res = await f(`${baseURL}${path}`, init)
    } catch (err) {
      throw new ApiError(0, `网络连接失败：${String(err)}`)
    }

    if (!res.ok) {
      let message: string
      try {
        const json = await res.json()
        message = json.detail ?? ''
      } catch {
        message = res.statusText || ''
      }
      if (!message) {
        message = `HTTP ${res.status}`
      }
      throw new ApiError(res.status, message)
    }

    return res.json()
  }

  return {
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    put: (path, body) => request('PUT', path, body),
    getHealth: () => request('GET', '/health') as Promise<HealthResponse>,
  }
}

export interface PollOptions {
  interval?: number
  timeout?: number
}

export async function pollTaskWithUpdates(
  client: BackendClient,
  taskId: string,
  onUpdate: (task: TranscriptionTask) => void,
  options?: PollOptions,
): Promise<TranscriptionTask> {
  const interval = options?.interval ?? 1000
  const timeout = options?.timeout ?? 60_000
  const startedAt = Date.now()

  while (true) {
    const task = await client.get(`/api/tasks/${taskId}`) as TranscriptionTask
    onUpdate(task)

    if (task.status === 'completed' || task.status === 'failed') {
      return task
    }

    if (Date.now() - startedAt > timeout) {
      throw new Error(`任务查询超时：${taskId}`)
    }

    await new Promise((resolve) => setTimeout(resolve, interval))
  }
}

/** @deprecated 使用 pollTaskWithUpdates 替代，支持实时进度更新 */
export async function pollTaskUntilDone(
  client: BackendClient,
  taskId: string,
  options?: PollOptions,
): Promise<TranscriptionTask> {
  return pollTaskWithUpdates(client, taskId, () => {}, options)
}
