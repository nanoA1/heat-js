/**
 * @module
 * Fine-grained reactive signals and React-compatible state hooks for Heat.
 */

let activeEffect = null;

/**
 * Runs a reactive side-effect whenever its tracked signals update.
 * @param {() => void} fn
 * @returns {void}
 */
export function createEffect(fn) {
  const execute = () => {
    activeEffect = execute;
    try { fn(); } finally { activeEffect = null; }
  };
  execute();
}

/**
 * Creates a reactive signal getter and setter tuple.
 * @template T
 * @param {T} initialValue
 * @returns {[() => T, (next: T | ((prev: T) => T)) => void]}
 */
export function createSignal(initialValue) {
  let value = initialValue;
  const subscribers = new Set();
  const read = () => {
    if (activeEffect) subscribers.add(activeEffect);
    return value;
  };
  const write = (next) => {
    value = typeof next === "function" ? next(value) : next;
    subscribers.forEach((fn) => fn());
  };
  return [read, write];
}

/**
 * Creates a reactive signal persisted to localStorage under the given key.
 * @template T
 * @param {string} key
 * @param {T} initialValue
 * @returns {[() => T, (next: T | ((prev: T) => T)) => void]}
 */
export function createPersistedSignal(key, initialValue) {
  let saved = null;
  try { saved = localStorage.getItem(key); } catch {}
  const startVal = saved !== null ? JSON.parse(saved) : initialValue;
  const [read, write] = createSignal(startVal);
  const writePersisted = (next) => {
    write(next);
    try { localStorage.setItem(key, JSON.stringify(read())); } catch {}
  };
  return [read, writePersisted];
}

/**
 * React-compatible state hook backed by createSignal.
 * @template T
 * @param {T} initialValue
 * @returns {[() => T, (next: T | ((prev: T) => T)) => void]}
 */
export function useState(initialValue) {
  return createSignal(initialValue);
}

/**
 * React-compatible effect hook backed by createEffect.
 * @param {() => void} fn
 * @returns {void}
 */
export function useEffect(fn) {
  createEffect(fn);
}

/**
 * Computes and memoizes a derived reactive value.
 * @template T
 * @param {() => T} fn
 * @returns {() => T}
 */
export function useMemo(fn) {
  const [get, set] = createSignal(undefined);
  createEffect(() => set(fn()));
  return get;
}

/**
 * Creates a mutable reference container.
 * @template T
 * @param {T} [initialValue]
 * @returns {{ current: T }}
 */
export function useRef(initialValue = null) {
  return { current: initialValue };
}

/**
 * Creates a context object for sharing state across component trees.
 * @template T
 * @param {T} defaultValue
 * @returns {{ Provider: (props: { value: T, children: any }) => any, _read: () => T }}
 */
export function createContext(defaultValue) {
  const stack = [defaultValue];
  return {
    Provider({ value, children }) {
      stack.push(value);
      const out = Array.isArray(children) ? children : [children];
      stack.pop();
      return out;
    },
    _read: () => stack[stack.length - 1],
  };
}

/**
 * Reads the current value from a Heat context.
 * @template T
 * @param {{ _read: () => T }} ctx
 * @returns {T}
 */
export function useContext(ctx) {
  return ctx._read();
}