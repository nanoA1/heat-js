/**
 * @module
 * Core entrypoint for the Heat runtime, exporting the Blade router, full-stack server utilities, and reactive signal primitives.
 */

export { createBlade } from "./runtime/heat-blade.ts";
export type {
  BladeApp,
  BladeHandler,
  BladeRequest,
  BladeResponse,
  RawHttpRequest,
  RawHttpResponse,
} from "./runtime/heat-blade.ts";
export { loadEnv, scanPages, startHeatServer } from "./runtime/heat-server.ts";
export type { PageRoute } from "./runtime/heat-server.ts";
export {
  createContext,
  createEffect,
  createPersistedSignal,
  createSignal,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "./runtime/heat-std.ts";
export type { HeatContext } from "./runtime/heat-std.ts";