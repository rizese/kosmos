import { contextBridge, ipcRenderer } from "electron";
import type { ChatUpdate, DesktopAPI, Snapshot } from "../contracts";

function subscribe<T>(channel: string, fn: (value: T) => void) {
  const listener = (_event: unknown, data: T) => fn(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: DesktopAPI = {
  snapshot: () => ipcRenderer.invoke("snapshot"),
  subscribe: (fn) => subscribe<Snapshot>("snapshot:update", fn),
  scan: () => ipcRenderer.invoke("scan"),
  connect: () => ipcRenderer.invoke("github:connect"),
  repositories: () => ipcRenderer.invoke("github:repositories"),
  selectRepository: (repo) => ipcRenderer.invoke("github:select", repo),
  install: () => ipcRenderer.invoke("github:install"),
  disconnect: () => ipcRenderer.invoke("github:disconnect"),
  act: (action) => ipcRenderer.invoke("github:act", action),
  history: (key) => ipcRenderer.invoke("chat:history", key),
  ask: (key, question, streamId) => ipcRenderer.invoke("chat:ask", key, question, streamId),
  onChat: (fn) => subscribe<ChatUpdate>("chat:delta", fn)
};
contextBridge.exposeInMainWorld("kosmos", api);
