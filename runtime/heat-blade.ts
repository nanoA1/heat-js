/**
 * @module
 * Express-style HTTP router, middleware pipeline, authentication guard, and JSON schema validator for Heat.
 */

import { Buffer } from "node:buffer";

/** Minimal Node-compatible incoming HTTP request interface. */
export interface RawHttpRequest extends AsyncIterable<Uint8Array> {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

/** Minimal Node-compatible outgoing HTTP response interface. */
export interface RawHttpResponse {
  headersSent: boolean;
  setHeader: (name: string, value: string) => void;
  writeHead: (statusCode: number, headers?: Record<string, string>) => void;
  end: (chunk?: string) => void;
}

/** Extended HTTP request object passed to Blade route handlers. */
export interface BladeRequest extends RawHttpRequest {
  path: string;
  query: Record<string, string>;
  params: Record<string, string>;
  json: <T = Record<string, unknown>>() => Promise<T>;
}

/** Extended HTTP response object passed to Blade route handlers. */
export interface BladeResponse extends RawHttpResponse {
  status: (code: number) => BladeResponse;
  json: (data: unknown) => void;
  send: (text: string) => void;
  html: (markup: string) => void;
  redirect: (location: string, code?: number) => void;
}

/** Middleware or route handler function signature. */
export type BladeHandler = (
  req: BladeRequest,
  res: BladeResponse,
  next: (err?: Error) => Promise<void>
) => void | Promise<void>;

/** Blade router instance interface. */
export interface BladeApp {
  use: (fn: BladeHandler) => BladeApp;
  auth: (expectedToken?: string) => BladeHandler;
  validate: (requiredFields?: string[]) => BladeHandler;
  get: (path: string, ...handlers: BladeHandler[]) => BladeApp;
  post: (path: string, ...handlers: BladeHandler[]) => BladeApp;
  put: (path: string, ...handlers: BladeHandler[]) => BladeApp;
  delete: (path: string, ...handlers: BladeHandler[]) => BladeApp;
  all: (path: string, ...handlers: BladeHandler[]) => BladeApp;
  handle: (rawReq: RawHttpRequest, rawRes: RawHttpResponse) => Promise<boolean>;
}

interface RouteEntry {
  method: string;
  regex: RegExp;
  paramNames: string[];
  handlers: BladeHandler[];
}

/** Creates a new Blade router instance with Express-compatible routing and middleware helpers. */
export function createBlade(): BladeApp {
  const middlewares: BladeHandler[] = [];
  const routes: RouteEntry[] = [];

  const addRoute = (method: string, pattern: string, ...handlers: BladeHandler[]): void => {
    const paramNames: string[] = [];
    const regexStr = pattern
      .replace(/\/:([^/]+)/g, (_, key: string) => { paramNames.push(key); return "/([^/]+)"; })
      .replace(/\*/g, ".*");
    routes.push({ method: method.toUpperCase(), regex: new RegExp("^" + regexStr + "$"), paramNames, handlers });
  };

  const app: BladeApp = {
    use(fn: BladeHandler): BladeApp { middlewares.push(fn); return app; },
    auth(expectedToken?: string): BladeHandler {
      return (req: BladeRequest, res: BladeResponse, next: (err?: Error) => Promise<void>): void => {
        const authHeader = String(req.headers["authorization"] || "");
        const heatKey = String(req.headers["x-heat-key"] || "");
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : heatKey;
        const required = expectedToken || "heat-dev-secret";
        if (!token || token !== required) { res.status(401).json({ error: "Unauthorized" }); return; }
        void next();
      };
    },
    validate(requiredFields: string[] = []): BladeHandler {
      return async (req: BladeRequest, res: BladeResponse, next: (err?: Error) => Promise<void>): Promise<void> => {
        try {
          const body = await req.json<Record<string, unknown>>();
          const missing = requiredFields.filter((f) => body[f] === undefined || body[f] === "");
          if (missing.length > 0) { res.status(400).json({ error: "Validation failed", missing }); return; }
          await next();
        } catch { res.status(400).json({ error: "Invalid JSON body" }); }
      };
    },
    get: (path: string, ...h: BladeHandler[]): BladeApp => { addRoute("GET", path, ...h); return app; },
    post: (path: string, ...h: BladeHandler[]): BladeApp => { addRoute("POST", path, ...h); return app; },
    put: (path: string, ...h: BladeHandler[]): BladeApp => { addRoute("PUT", path, ...h); return app; },
    delete: (path: string, ...h: BladeHandler[]): BladeApp => { addRoute("DELETE", path, ...h); return app; },
    all: (path: string, ...h: BladeHandler[]): BladeApp => { addRoute("ALL", path, ...h); return app; },
    async handle(rawReq: RawHttpRequest, rawRes: RawHttpResponse): Promise<boolean> {
      const host = String(rawReq.headers.host || "localhost");
      const url = new URL(rawReq.url || "/", "http://" + host);
      let statusCode = 200;
      let parsedBody: unknown = undefined;

      const req = Object.assign(rawReq, {
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        params: {} as Record<string, string>,
        async json<T = Record<string, unknown>>(): Promise<T> {
          if (parsedBody !== undefined) return parsedBody as T;
          const chunks: Uint8Array[] = [];
          for await (const chunk of rawReq) chunks.push(chunk);
          const raw = Buffer.concat(chunks).toString("utf8");
          parsedBody = raw ? JSON.parse(raw) : {};
          return parsedBody as T;
        },
      }) as BladeRequest;

      const res = Object.assign(rawRes, {
        status(code: number): BladeResponse { statusCode = code; return res; },
        json(data: unknown): void { if (!rawRes.headersSent) { rawRes.writeHead(statusCode, { "Content-Type": "application/json" }); rawRes.end(JSON.stringify(data)); } },
        send(text: string): void { if (!rawRes.headersSent) { rawRes.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" }); rawRes.end(String(text)); } },
        html(markup: string): void { if (!rawRes.headersSent) { rawRes.writeHead(statusCode, { "Content-Type": "text/html; charset=utf-8" }); rawRes.end(String(markup)); } },
        redirect(location: string, code = 302): void { if (!rawRes.headersSent) { rawRes.writeHead(code, { Location: location }); rawRes.end(); } },
      }) as BladeResponse;

      const matched = routes.find((r) => (r.method === req.method || r.method === "ALL") && r.regex.test(url.pathname));
      if (matched) {
        const matchArr = url.pathname.match(matched.regex);
        const values = matchArr ? matchArr.slice(1) : [];
        matched.paramNames.forEach((name, idx) => { req.params[name] = decodeURIComponent(values[idx] || ""); });
      }
      const chain = [...middlewares, ...(matched ? matched.handlers : [])];
      let index = 0;
      const next = async (err?: Error): Promise<void> => {
        if (err) { res.status(500).json({ error: err.message || String(err) }); return; }
        const fn = chain[index++];
        if (!fn) { if (!rawRes.headersSent) res.status(404).json({ error: "Blade: Cannot " + (req.method || "GET") + " " + url.pathname }); return; }
        try { await fn(req, res, next); } catch (e) { res.status(500).json({ error: (e as Error).message || "Blade Internal Error" }); }
      };
      await next();
      return rawRes.headersSent;
    },
  };
  return app;
}