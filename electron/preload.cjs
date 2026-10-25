// Exposes a tiny, explicit bridge to the renderer. Nothing else from Node leaks in.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pulse', {
  isDesktop: true,
  platform: process.platform,
  getMaterial: () => ipcRenderer.invoke('pulse:get-material'),
  setMaterial: (m) => ipcRenderer.invoke('pulse:set-material', m),
  setTitleBar: (opts) => ipcRenderer.invoke('pulse:title-bar', opts),
  mini: (show) => ipcRenderer.invoke('pulse:mini', show),
  miniWindow: (prefs) => ipcRenderer.invoke('pulse:mini-window', prefs),
  gpu: (pref) => ipcRenderer.invoke('pulse:gpu', pref),
  relaunch: () => ipcRenderer.invoke('pulse:relaunch'),
  focusMain: () => ipcRenderer.invoke('pulse:focus-main'),
  googleLogin: () => ipcRenderer.invoke('pulse:google-login'),
  googleLogout: () => ipcRenderer.invoke('pulse:google-logout'),
});
