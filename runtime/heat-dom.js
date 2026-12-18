/**
 * @module
 * Fine-grained DOM hyperscript renderer, ErrorBoundary, and Suspense components for Heat.
 */

import { createEffect } from "./heat-std.js";

/**
 * Creates a DOM element or invokes a functional component with fine-grained signal bindings.
 * @param {string | Function} tag
 * @param {Record<string, any> | null} props
 * @param {...any} children
 * @returns {any}
 */
export function h(tag, props, ...children) {
  if (typeof tag === "function") return tag({ ...(props || {}), children });
  const el = document.createElement(tag);
  if (props) {
    for (const [key, val] of Object.entries(props)) {
      if (key === "ref") {
        if (typeof val === "function") val(el);
        else if (val && typeof val === "object") val.current = el;
      } else if (key.startsWith("on") && typeof val === "function") {
        el.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === "className") {
        if (typeof val === "function") createEffect(() => { el.className = val(); });
        else el.className = val;
      } else if (key === "style" && typeof val === "object") {
        Object.assign(el.style, val);
      } else if (key === "value" || key === "checked") {
        if (typeof val === "function") createEffect(() => { el[key] = val(); });
        else el[key] = val;
      } else if (typeof val === "function") {
        createEffect(() => el.setAttribute(key, val()));
      } else if (val !== false && val != null) {
        el.setAttribute(key, val === true ? "" : val);
      }
    }
  }
  children.flat().forEach((child) => {
    if (typeof child === "function") {
      const marker = document.createTextNode("");
      el.appendChild(marker);
      createEffect(() => { marker.textContent = String(child() ?? ""); });
    } else if (child instanceof Node) {
      el.appendChild(child);
    } else if (child != null && child !== false) {
      el.appendChild(document.createTextNode(String(child)));
    }
  });
  return el;
}

/**
 * Catches synchronous rendering errors and renders a fallback node.
 * @param {{ fallback: any, children: any }} props
 * @returns {any}
 */
export function ErrorBoundary({ fallback, children }) {
  try {
    return typeof children === "function" ? children() : children;
  } catch (err) {
    return typeof fallback === "function" ? fallback(err) : (fallback || document.createTextNode("Render Error"));
  }
}

/**
 * Renders a fallback node while an asynchronous child promise resolves.
 * @param {{ fallback: any, children: any }} props
 * @returns {HTMLElement}
 */
export function Suspense({ fallback, children }) {
  const wrapper = document.createElement("div");
  const resolved = typeof children === "function" ? children() : children;
  if (resolved instanceof Promise) {
    if (fallback) wrapper.appendChild(typeof fallback === "function" ? fallback() : fallback);
    resolved.then((node) => { wrapper.innerHTML = ""; wrapper.appendChild(node); });
  } else if (resolved) {
    wrapper.appendChild(resolved);
  }
  return wrapper;
}

/**
 * Mounts a Heat component or DOM node into a target container element.
 * @param {Function | Node} component
 * @param {HTMLElement} container
 * @returns {void}
 */
export function render(component, container) {
  container.innerHTML = "";
  const node = typeof component === "function" ? component() : component;
  container.appendChild(node);
}