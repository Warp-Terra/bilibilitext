/// <reference types="vite/client" />

interface BackendInfo {
  port: number
  token: string
}

interface ElectronAPI {
  getBackendInfo: () => Promise<BackendInfo>
}

interface Window {
  electronAPI: ElectronAPI
}
