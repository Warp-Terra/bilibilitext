import { describe, it, expect, vi } from 'vitest'
import {
  createBackendClient,
  pollTaskWithUpdates,
  pollTaskUntilDone,
  PROVIDER_MODELS,
  ApiError,
  type BackendClient,
  type FetchFn,
  type TranscriptionTask,
} from './api'

function createMockFetcher(handlers: Record<string, Response>): FetchFn {
  return vi.fn(async (url: string, init?: RequestInit) => {
    for (const [path, response] of Object.entries(handlers)) {
      if (url.endsWith(path)) {
        return response
      }
    }
    return new Response(JSON.stringify({ detail: 'not found' }), { status: 404 })
  })
}

function makeFakeTask(overrides: Partial<TranscriptionTask> = {}): TranscriptionTask {
  return {
    id: 'test-id',
    source: '/tmp/test.mp4',
    provider: 'fake',
    model: 'small',
    status: 'queued',
    stage: '',
    progress: 0,
    message: '',
    indeterminate: false,
    result_text: '',
    result_path: '',
    error_message: '',
    ...overrides,
  }
}

describe('createBackendClient', () => {
  const info = { port: 9999, token: 'test-token' }

  it('自动拼接 base URL 和添加 X-API-Token header', async () => {
    let capturedURL = ''
    let capturedHeaders: Record<string, string> = {}

    const fetcher: FetchFn = vi.fn(async (url, init) => {
      capturedURL = url
      capturedHeaders = (init?.headers as Record<string, string>) ?? {}
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    })

    const client = createBackendClient(info, fetcher)
    await client.get('/api/config')

    expect(capturedURL).toBe(`http://127.0.0.1:${info.port}/api/config`)
    expect(capturedHeaders['X-API-Token']).toBe(info.token)
    expect(capturedHeaders['Content-Type']).toBe('application/json')
  })

  it('POST 发送 JSON body', async () => {
    let capturedBody = ''

    const fetcher: FetchFn = vi.fn(async (_url, init) => {
      capturedBody = (init?.body as string) ?? ''
      return new Response(JSON.stringify({ task_id: 'abc', status: 'queued' }), { status: 200 })
    })

    const client = createBackendClient(info, fetcher)
    await client.post('/api/tasks/transcribe', { source: 'test', provider: 'fake', model: 'small' })

    expect(JSON.parse(capturedBody)).toEqual({ source: 'test', provider: 'fake', model: 'small' })
  })

  it('PUT 发送 JSON body', async () => {
    let capturedBody = ''

    const fetcher: FetchFn = vi.fn(async (_url, init) => {
      capturedBody = (init?.body as string) ?? ''
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    })

    const client = createBackendClient(info, fetcher)
    await client.put('/api/config', { language: 'en-US' })

    expect(JSON.parse(capturedBody)).toEqual({ language: 'en-US' })
  })
})

describe('ApiError 错误解析', () => {
  const info = { port: 9999, token: 'test-token' }
  let client: BackendClient

  it('非 2xx 响应：优先解析 JSON detail 字段', async () => {
    const fetcher = createMockFetcher({
      '/api/config': new Response(JSON.stringify({ detail: 'config not found' }), { status: 404 }),
    })
    client = createBackendClient(info, fetcher)

    await expect(client.get('/api/config')).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'config not found',
    })
  })

  it('非 2xx 响应：JSON 解析失败时 fallback 到 statusText', async () => {
    const fetcher = createMockFetcher({
      '/api/config': new Response('not json', { status: 500, statusText: 'Internal Server Error' }),
    })
    client = createBackendClient(info, fetcher)

    await expect(client.get('/api/config')).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
      message: 'Internal Server Error',
    })
  })

  it('非 2xx 响应：两者都为空时使用 HTTP status 兜底', async () => {
    const fetcher = createMockFetcher({
      '/api/config': new Response('', { status: 502 }),
    })
    client = createBackendClient(info, fetcher)

    await expect(client.get('/api/config')).rejects.toMatchObject({
      name: 'ApiError',
      status: 502,
      message: 'HTTP 502',
    })
  })

  it('网络连接失败时抛出 ApiError', async () => {
    const fetcher: FetchFn = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    client = createBackendClient(info, fetcher)

    await expect(client.get('/api/config')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      message: expect.stringContaining('网络连接失败') as string,
    })
  })
})

describe('pollTaskUntilDone', () => {
  const info = { port: 9999, token: 'test-token' }

  it('任务 completed 时停止并返回任务对象', async () => {
    const completedTask = makeFakeTask({ status: 'completed', result_text: 'hello world' })
    const fetcher = createMockFetcher({
      '/api/tasks/test-id': new Response(JSON.stringify(completedTask), { status: 200 }),
    })
    const client = createBackendClient(info, fetcher)

    const result = await pollTaskUntilDone(client, 'test-id', { interval: 10 })
    expect(result.status).toBe('completed')
    expect(result.result_text).toBe('hello world')
  })

  it('任务 failed 时停止并返回任务对象（非抛异常）', async () => {
    const failedTask = makeFakeTask({ status: 'failed', error_message: 'something broke' })
    const fetcher = createMockFetcher({
      '/api/tasks/test-id': new Response(JSON.stringify(failedTask), { status: 200 }),
    })
    const client = createBackendClient(info, fetcher)

    const result = await pollTaskUntilDone(client, 'test-id', { interval: 10 })
    expect(result.status).toBe('failed')
    expect(result.error_message).toBe('something broke')
  })

  it('超时场景抛出错误', async () => {
    const queuedTask = makeFakeTask({ status: 'queued' })
    const fetcher: FetchFn = vi.fn(async () => {
      return new Response(JSON.stringify(queuedTask), { status: 200 })
    })
    const client = createBackendClient(info, fetcher)

    await expect(
      pollTaskUntilDone(client, 'test-id', { interval: 10, timeout: 30 }),
    ).rejects.toThrow('任务查询超时')
  })

  it('从 queued 到 completed 的完整流转', async () => {
    let callCount = 0
    const fetcher: FetchFn = vi.fn(async () => {
      callCount++
      if (callCount <= 2) {
        return new Response(JSON.stringify(makeFakeTask({ status: 'queued' })), { status: 200 })
      }
      return new Response(
        JSON.stringify(makeFakeTask({ status: 'completed', result_text: 'done' })),
        { status: 200 },
      )
    })
    const client = createBackendClient(info, fetcher)

    const result = await pollTaskUntilDone(client, 'test-id', { interval: 10 })
    expect(result.status).toBe('completed')
    expect(result.result_text).toBe('done')
    expect(callCount).toBeGreaterThanOrEqual(3)
  })
})

describe('pollTaskWithUpdates', () => {
  const info = { port: 9999, token: 'test-token' }

  it('每次轮询时调用 onUpdate', async () => {
    const completedTask = makeFakeTask({ status: 'completed', result_text: 'done', stage: 'transcribing' })
    const fetcher = createMockFetcher({
      '/api/tasks/test-id': new Response(JSON.stringify(completedTask), { status: 200 }),
    })
    const client = createBackendClient(info, fetcher)
    const updates: TranscriptionTask[] = []

    const result = await pollTaskWithUpdates(client, 'test-id', (t) => updates.push(t), { interval: 10 })
    expect(result.status).toBe('completed')
    expect(updates.length).toBeGreaterThanOrEqual(1)
    expect(updates[0].stage).toBe('transcribing')
  })

  it('queued → running → completed 流转中多次调用 onUpdate', async () => {
    let callCount = 0
    const fetcher: FetchFn = vi.fn(async () => {
      callCount++
      if (callCount <= 2) {
        return new Response(
          JSON.stringify(makeFakeTask({ status: 'queued', stage: 'queued', indeterminate: true })),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify(makeFakeTask({ status: 'completed', stage: 'completed', result_text: 'done', indeterminate: false })),
        { status: 200 },
      )
    })
    const client = createBackendClient(info, fetcher)
    const updates: TranscriptionTask[] = []

    await pollTaskWithUpdates(client, 'test-id', (t) => updates.push(t), { interval: 10 })
    expect(updates.length).toBeGreaterThanOrEqual(3)
    expect(updates[0].stage).toBe('queued')
    expect(updates[0].indeterminate).toBe(true)
    expect(updates[updates.length - 1].status).toBe('completed')
    expect(updates[updates.length - 1].indeterminate).toBe(false)
  })

  it('任务 failed 时 onUpdate 被调用，不抛异常', async () => {
    const failedTask = makeFakeTask({ status: 'failed', error_message: 'boom', stage: 'failed' })
    const fetcher = createMockFetcher({
      '/api/tasks/test-id': new Response(JSON.stringify(failedTask), { status: 200 }),
    })
    const client = createBackendClient(info, fetcher)
    const updates: TranscriptionTask[] = []

    const result = await pollTaskWithUpdates(client, 'test-id', (t) => updates.push(t), { interval: 10 })
    expect(result.status).toBe('failed')
    expect(result.error_message).toBe('boom')
    expect(updates.length).toBeGreaterThanOrEqual(1)
  })

  it('超时时抛出异常', async () => {
    const queuedTask = makeFakeTask({ status: 'queued' })
    const fetcher: FetchFn = vi.fn(async () => {
      return new Response(JSON.stringify(queuedTask), { status: 200 })
    })
    const client = createBackendClient(info, fetcher)
    const updates: TranscriptionTask[] = []

    await expect(
      pollTaskWithUpdates(client, 'test-id', (t) => updates.push(t), { interval: 10, timeout: 30 }),
    ).rejects.toThrow('任务查询超时')
  })
})

describe('PROVIDER_MODELS', () => {
  it('whisper 模型列表包含 tiny/base/small/medium/large', () => {
    expect(PROVIDER_MODELS.whisper).toEqual(['tiny', 'base', 'small', 'medium', 'large'])
  })

  it('fake 模型列表包含 fake', () => {
    expect(PROVIDER_MODELS.fake).toEqual(['fake'])
  })

  it('volcengine 模型列表包含 bigmodel', () => {
    expect(PROVIDER_MODELS.volcengine).toEqual(['bigmodel'])
  })
})

describe('getHealth', () => {
  const info = { port: 9999, token: 'test-token' }

  it('调用 /health 路径并返回 ffmpeg_available / whisper_available', async () => {
    let capturedURL = ''
    const fetcher: FetchFn = vi.fn(async (url) => {
      capturedURL = url
      return new Response(JSON.stringify({
        status: 'ok',
        version: '0.1.0',
        ffmpeg_available: true,
        whisper_available: false,
      }), { status: 200 })
    })

    const client = createBackendClient(info, fetcher)
    const health = await client.getHealth()

    expect(capturedURL).toBe(`http://127.0.0.1:${info.port}/health`)
    expect(health.status).toBe('ok')
    expect(health.version).toBe('0.1.0')
    expect(health.ffmpeg_available).toBe(true)
    expect(health.whisper_available).toBe(false)
  })
})
