/// <reference types="electron-vite/node" />

export interface BackendInfo {
  port: number
  token: string
}

export interface ElectronAPI {
  getBackendInfo: () => Promise<BackendInfo>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
