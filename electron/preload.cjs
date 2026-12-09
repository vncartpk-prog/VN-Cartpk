const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_CHANNELS = new Set([
  'db:dashboard',
  'db:settings:get',
  'db:settings:update',
  'db:security:verifyPin',
  'db:security:setPin',
  'db:maintenance:integrity',
  'db:maintenance:clearAll',
  'media:upload',
  'db:products:list',
  'db:products:create',
  'db:products:update',
  'db:products:delete',
  'db:products:adjustStock',
  'db:stock:movements',
  'db:customers:list',
  'db:customers:profile',
  'db:customers:create',
  'db:customers:update',
  'db:customers:delete',
  'db:devices:add',
  'db:devices:update',
  'db:devices:delete',
  'db:devices:search',
  'db:bills:list',
  'db:bills:detail',
  'db:bills:create',
  'db:payments:list',
  'db:payments:receive',
  'db:payments:reverse',
  'db:audit:list',
  'db:reports',
  'backup:list',
  'backup:create',
  'backup:restore',
]);

contextBridge.exposeInMainWorld('electronAPI', {
  isDesktop: true,
  invoke: (channel, payload) => {
    if (!ALLOWED_CHANNELS.has(channel)) {
      return Promise.reject(new Error(`Blocked IPC channel: ${channel}`));
    }
    return ipcRenderer.invoke(channel, payload);
  },
  pickBackupFolder: () => ipcRenderer.invoke('dialog:pickBackupFolder'),
  savePdfBytes: (filename, base64Data) => ipcRenderer.invoke('pdf:saveBytes', { filename, base64Data }),
  printCurrentWindow: () => ipcRenderer.invoke('window:print'),
});
