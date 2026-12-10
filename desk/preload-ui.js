'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const send = (ch) => (...a) => ipcRenderer.send(ch, ...a);
contextBridge.exposeInMainWorld('desk', {
  newTab: send('ui:new-tab'), closeTab: send('ui:close-tab'), activate: send('ui:activate'),
  go: send('ui:go'), back: send('ui:back'), forward: send('ui:forward'), reload: send('ui:reload'),
  toggleConsole: send('ui:toggle-console'), help: send('ui:help'),
  pick: send('ui:pick'), closeSwitcher: send('ui:close-switcher'), switcherReady: send('ui:switcher-ready'),
  onSwitcher: (cb) => ipcRenderer.on('switcher', (_e, m) => cb(m)), drag: send('ui:drag'), ready: send('ui:ready'),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
  onFocusAddress: (cb) => ipcRenderer.on('focus-address', () => cb()),
});
