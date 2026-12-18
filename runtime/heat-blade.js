/**
 * @module
 * Express-style HTTP router, middleware pipeline, authentication guard, and JSON schema validator for Heat.
 */

/**
 * Creates a new Blade router instance with Express-compatible routing and middleware helpers.
 * @returns {Record<string, any>}
 */
export function createBlade() {
  const middlewares = [];
  const routes = [];

  const addRoute = (method, pattern, ...handlers) => {
    const paramNames = [];
    const regexStr = pattern
      .replace(/\/:([^/]+)/g, (_, key) => { paramNames.push(key); return "/([^/]+)"; })
      .replace(/\*/g, ".*");
    routes.push({ method: method.toUpperCase(), regex: new RegExp(`^${regexStr}$`), paramNames, handlers });
  };

  const app = {
    use(fn) { middlewares.push(fn); return app; },
    auth(expectedToken) {
      return (req, res, next) => {
        const authHeader = req.headers["authorization"] || "";
        const heatKey = req.headers["x-heat-key"] || "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : heatKey;
        const required = expectedToken || "heat-dev-secret";
        if (!token || token !== required) { res.status(401).json({ error: "Unauthorized" }); return; }
        next();
      };
    },
    validate(requiredFields = []) {
      return async (req, res, next) => {
        try {
          const body = await req.json();
          const missing = requiredFields.filter((f) => body[f] === undefined || body[f] === "");
          if (missing.length > 0) { res.status(400).json({ error: "Validation failed", missing }); return; }
          next();
        } catch { res.status(400).json({ error: "Invalid JSON body" }); }
      };
    },
    get: (path, ...h) => { addRoute("GET", path, ...h); return app; },
    post: (path, ...h) => { addRoute("POST", path, ...h); return app; },
    put: (path, ...h) => { addRoute("PUT", path, ...h); return app; },
    delete: (path, ...h) => { addRoute("DELETE", path, ...h); return app; },
    all: (path, ...h) => { addRoute("ALL", path, ...h); return app; },
    async handle(rawReq, rawRes) {
      const url = new URL(rawReq.url, `http://${rawReq.headers.host || "localhost"}`);
      let statusCode = 200;
      const req = Object.assign(rawReq, {
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        params: {},
        async json() {
          if (req._parsedBody !== undefined) return req._parsedBody;
          const chunks = [];
          for await (const chunk of rawReq) chunks.push(chunk);
          const raw = Buffer.concat(chunks).toString("utf8");
          req._parsedBody = raw ? JSON.parse(raw) : {};
          return req._parsedBody;
        },
      });
      const res = Object.assign(rawRes, {
        status(code) { statusCode = code; return res; },
        json(data) { if (!rawRes.headersSent) { rawRes.writeHead(statusCode, { "Content-Type": "application/json" }); rawRes.end(JSON.stringify(data)); } },
        send(text) { if (!rawRes.headersSent) { rawRes.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" }); rawRes.end(String(text)); } },
        html(markup) { if (!rawRes.headersSent) { rawRes.writeHead(statusCode, { "Content-Type": "text/html; charset=utf-8" }); rawRes.end(String(markup)); } },
        redirect(location, code = 302) { if (!rawRes.headersSent) { rawRes.writeHead(code, { Location: location }); rawRes.end(); } },
      });
      const matched = routes.find((r) => (r.method === req.method || r.method === "ALL") && r.regex.test(url.pathname));
      if (matched) {
        const values = url.pathname.match(matched.regex).slice(1);
        matched.paramNames.forEach((name, idx) => { req.params[name] = decodeURIComponent(values[idx] || ""); });
      }
      const chain = [...middlewares, ...(matched ? matched.handlers : [])];
      let index = 0;
      const next = async (err) => {
        if (err) { res.status(500).json({ error: err.message || String(err) }); return; }
        const fn = chain[index++];
        if (!fn) { if (!rawRes.headersSent) res.status(404).json({ error: `Blade: Cannot ${req.method} ${url.pathname}` }); return; }
        try { await fn(req, res, next); } catch (e) { res.status(500).json({ error: e.message || "Blade Internal Error" }); }
      };
      await next();
      return rawRes.headersSent;
    },
  };
  return app;
}