export function createStore(initialState) {
  let state = { ...initialState };
  const listeners = new Map();

  function notify(changedKeys) {
    const notified = new Set();
    for (const key of changedKeys) {
      const bucket = listeners.get(key);
      if (!bucket) continue;
      for (const fn of bucket) {
        if (notified.has(fn)) continue;
        notified.add(fn);
        fn(state, changedKeys);
      }
    }
  }

  return {
    getState() {
      return state;
    },
    subscribe(keys, fn) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) {
        if (!listeners.has(key)) listeners.set(key, new Set());
        listeners.get(key).add(fn);
      }
      return () => {
        for (const key of list) {
          listeners.get(key)?.delete(fn);
        }
      };
    },
    setState(patch) {
      const changed = [];
      const next = { ...state };
      for (const [key, value] of Object.entries(patch)) {
        if (!Object.is(state[key], value)) {
          next[key] = value;
          changed.push(key);
        }
      }
      if (changed.length === 0) return;
      state = next;
      notify(changed);
    },
  };
}
