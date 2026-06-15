import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  getBackendInfo: () => ipcRenderer.invoke('get-backend-info')
})
