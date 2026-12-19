/**
 * @module
 * Unified full-stack server runtime for Heat, providing environment loading, file-system page scanning, and Blade API routing.
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import type { BladeApp, RawHttpRequest, RawHttpResponse } from "./heat-blade.ts";

export { createBlade } from "./heat-blade.ts";

/** Page route mapping entry returned by scanPages. */
export interface PageRoute {
  route: string;
  file: string;
}

/** Loads environment variables from .env and .realme files in the target directory. */
export function loadEnv(rootDir: string = process.cwd()): Record<string, string> {
  const env: Record<string, string> = { MODE: process.env.NODE_ENV || "development" };
  for (const file of [".env", ".realme"]) {
    const p = path.join(rootDir, file);
    if (fs.existsSync(p)) {
      for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const [k, ...v] = trimmed.split("=");
        if (k) env[k.trim()] = v.join("=").trim().replace(/^["']|["']$/g, "");
      }
    }
  }
  return env;
}

/** Scans the app/pages directory and maps page filenames to URL route definitions. */
export function scanPages(pagesDir: string = path.join(process.cwd(), "app/pages")): PageRoute[] {
  if (!fs.existsSync(pagesDir)) return [];
  return fs.readdirSync(pagesDir)
    .filter((f) => f.endsWith(".jsx") || f.endsWith(".tsx") || f.endsWith(".js"))
    .map((file) => {
      const name = file.replace(/\.(jsx|tsx|js)$/, "");
      const route = name === "index" ? "/" : "/" + name.replace(/\[([^\]]+)\]/g, ":$1");
      return { route, file: "/app/pages/" + file };
    });
}

/** Starts the Heat full-stack HTTP server on the specified port with an optional Blade router. */
export function startHeatServer(port = 4000, bladeApp?: BladeApp): unknown {
  const env = loadEnv();
  const pages = scanPages();

  const server = http.createServer(async (req: RawHttpRequest, res: RawHttpResponse) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,x-heat-key");
    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

    const url = new URL(req.url || "/", "http://localhost:" + port);

    if (url.pathname === "/__heat/manifest") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ engine: "heat.js + Blade v3.5.3", pages, env }));
      return;
    }

    if (bladeApp && url.pathname.startsWith("/api/")) {
      const handled = await bladeApp.handle(req, res);
      if (handled) return;
    }

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "heat.js + Blade active", pages }));
  });

  server.listen(port, () => {
    console.log("heat.js + Blade listening on http://localhost:" + port);
  });

  return server;
}