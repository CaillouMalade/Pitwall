const { contextBridge, ipcRenderer } = require("electron");

let status = "idle";
const subscribers = new Set();
ipcRenderer.on("updates:status", (_event, value) => {
  status = value;
  for (const notify of subscribers) notify();
});
contextBridge.exposeInMainWorld("pitwallDesktop", {
  isDesktop: true,
  status: () => status,
  subscribe(notify) {
    subscribers.add(notify);
    return () => {
      subscribers.delete(notify);
    };
  },
  update: () => ipcRenderer.send("updates:click"),
});
