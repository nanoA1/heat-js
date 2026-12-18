/**
 * @module
 * Fine-grained reactive signals and React-compatible state hooks for Heat.
 */

let activeEffect: (() => void) | null = null;

/** Runs a reactive side-effect whenever its tracked signals update. */
export function createEffect(fn: () => void): void {
  const execute = (): void => {
    activeEffect = execute;
    try { fn(); } finally { activeEffect = null; }
  };
  execute();
}

/** Creates a reactive signal getter and setter tuple. */
export function createSignal<T>(initialValue: T): [() => T, (next: T | ((prev: T) => T)) => void] {
  let value = initialValue;
  const subscribers = new Set<() => void>();
  const read = (): T => {
    if (activeEffect) subscribers.add(activeEffect);
    return value;
  };
  const write = (next: T | ((prev: T) => T)): void => {
    value = typeof next === "function" ? (next as (prev: T) => T)(value) : next;
    subscribers.forEach((fn) => fn());
  };
  return [read, write];
}

/** Creates a reactive signal persisted to localStorage under the given key. */
export function createPersistedSignal<T>(key: string, initialValue: T): [() => T, (next: T | ((prev: T) => T)) => void] {
  let saved: string | null = null;
  try { saved = globalThis.localStorage?.getItem(key) ?? null; } catch {}
  const startVal: T = saved !== null ? JSON.parse(saved) : initialValue;
  const [read, write] = createSignal<T>(startVal);
  const writePersisted = (next: T | ((prev: T) => T)): void => {
    write(next);
    try { globalThis.localStorage?.setItem(key, JSON.stringify(read())); } catch {}
  };
  return [read, writePersisted];
}

/** React-compatible state hook backed by createSignal. */
export function useState<T>(initialValue: T): [() => T, (next: T | ((prev: T) => T)) => void] {
  return createSignal<T>(initialValue);
}

/** React-compatible effect hook backed by createEffect. */
export function useEffect(fn: () => void): void {
  createEffect(fn);
}

/** Computes and memoizes a derived reactive value. */
export function useMemo<T>(fn: () => T): () => T | undefined {
  const [get, set] = createSignal<T | undefined>(undefined);
  createEffect(() => set(fn()));
  return get;
}

/** Creates a mutable reference container. */
export function useRef<T>(initialValue: T | null = null): { current: T | null } {
  return { current: initialValue };
}

/** Context object returned by createContext. */
export interface HeatContext<T> {
  Provider: (props: { value: T; children: unknown }) => unknown;
  _read: () => T;
}

/** Creates a context object for sharing state across component trees. */
export function createContext<T>(defaultValue: T): HeatContext<T> {
  const stack: T[] = [defaultValue];
  return {
    Provider({ value, children }: { value: T; children: unknown }): unknown {
      stack.push(value);
      const out = Array.isArray(children) ? children : [children];
      stack.pop();
      return out;
    },
    _read: (): T => stack[stack.length - 1],
  };
}

/** Reads the current value from a Heat context. */
export function useContext<T>(ctx: HeatContext<T>): T {
  return ctx._read();
}