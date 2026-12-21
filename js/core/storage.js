const NAMESPACE = "vs";
const memoryCache = new Map();
let storageAvailable = null;

function checkStorage() {
  if (storageAvailable !== null) return storageAvailable;
  try {
    const testKey = "__vs_test__";
    window.localStorage.setItem(testKey, "1");
    window.localStorage.removeItem(testKey);
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
  return storageAvailable;
}

export function isStorageAvailable() {
  return checkStorage();
}

export function readStorage(name, version, fallback) {
  const key = `${NAMESPACE}:${name}:v${version}`;
  if (memoryCache.has(key)) return memoryCache.get(key);
  if (!checkStorage()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw);
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return fallback;
  }
}

export function writeStorage(name, version, value) {
  const key = `${NAMESPACE}:${name}:v${version}`;
  memoryCache.set(key, value);
  if (!checkStorage()) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(name, version) {
  const key = `${NAMESPACE}:${name}:v${version}`;
  memoryCache.delete(key);
  if (!checkStorage()) return false;
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

window.addEventListener("storage", (event) => {
  if (event.key && event.key.startsWith(`${NAMESPACE}:`)) {
    memoryCache.delete(event.key);
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    memoryCache.clear();
  }
});
