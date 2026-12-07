import { granttMcp, readAiDraft } from '../worker/ai-drafts.mjs';
import { roomRequest } from '../worker/rooms.mjs';
import { blobStore } from '../server/blob-store.mjs';
import { browserLogin, browserUser, matches } from '../server/access.mjs';

const noStore = { 'Cache-Control': 'private, no-store' };
const response = (error, status, headers = {}) => Response.json({ error }, { status, headers: { ...noStore, ...headers } });
const owner = 'grantt-workspace';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const route = url.searchParams.get('granttRoute') ?? url.pathname;
    url.searchParams.delete('granttRoute');
    if (route === '/api/access') return browserLogin(request, process.env.GRANTT_ACCESS_KEY);

    // The browser and MCP credentials belong to the same Grantt workspace.
    // Discard identity headers from callers before invoking the shared handlers.
    const headers = new Headers(request.headers);
    for (const key of ['oai-authenticated-user-id', 'oai-authenticated-user-email',
      'oai-authenticated-user-full-name', 'oai-authenticated-user-full-name-encoding']) headers.delete(key);
    if (route === '/mcp') {
      const auth = headers.get('authorization') ?? '';
      if (!process.env.GRANTT_MCP_TOKEN) return response('mcp_not_configured', 503);
      if (!auth.startsWith('Bearer ') || !matches(process.env.GRANTT_MCP_TOKEN, auth.slice(7)))
        return response('sign_in_required', 401, { 'WWW-Authenticate': 'Bearer realm="Grantt MCP"' });
      headers.set('oai-authenticated-user-id', owner);
      const productionHost = process.env.VERCEL_ENV === 'production' ? process.env.VERCEL_PROJECT_PRODUCTION_URL : null;
      const origin = productionHost ? 'https://' + productionHost : url.origin;
      return granttMcp(new Request(request, { headers }), { BUCKET: blobStore }, origin);
    }
    if (!/^\/api\/(rooms|reports|ai-drafts)(?:\/|$)/.test(route)) return response('not_found', 404);
    if (!browserUser(request, process.env.GRANTT_ACCESS_KEY)) return response('sign_in_required', 401);
    url.pathname = route;
    headers.set('oai-authenticated-user-id', owner);
    try {
      const authenticated = new Request(request, { headers });
      const handler = route.startsWith('/api/ai-drafts/') ? readAiDraft : roomRequest;
      return await handler(authenticated, { BUCKET: blobStore }, url);
    } catch {
      return response('storage_unavailable', 503);
    }
  },
};
