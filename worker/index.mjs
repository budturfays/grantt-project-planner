import { roomRequest } from "./rooms.mjs";
import { assets } from "./assets.mjs";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (/^\/api\/(?:rooms|reports)(?:\/|$)/.test(url.pathname)) {
      try {
        return await roomRequest(request, env, url);
      } catch {
        return Response.json({ error: "storage_unavailable" }, { status: 503, headers: { "Cache-Control":"no-store" } });
      }
    }
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    const name = url.pathname === "/" ? "/index.html" : url.pathname;
    if (!Object.hasOwn(assets, name)) return new Response("Not found", { status: 404 });
    const [type, base64, etag] = assets[name];
    const headers = {
      "Content-Type": type,
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "ETag": etag,
    };
    if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });
    const data = request.method === "HEAD" ? null : Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    return new Response(data, { headers });
  },
};
