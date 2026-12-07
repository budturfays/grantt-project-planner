import { draftSchema, prepareDraft } from '../dist/ai-draft-model.mjs';
import { iso } from '../dist/schedule.mjs';
import { analyzeDraft, analyzeDraftSchema, compareDraftSchema, compareDrafts, previewDraft } from './draft-insights.mjs';

const UUID = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;
const MAX_REQUEST_BYTES = 256 * 1024;
const MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const toolset = [
  {
    name: 'grantt_planning_rules',
    description: 'Read the Grantt draft planning rules and discover how to submit a draft for human review.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'grantt_create_draft',
    description: 'Validate an AI project schedule and save it as a private Grantt draft for review. Returns its review link and calculated finish. This tool never applies the draft or alters a live schedule.',
    inputSchema: draftSchema,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'grantt_preview_plan',
    description: 'Check an unsaved draft and calculate project finish, variance to target, critical activity count and milestone count. Use it to revise proposals before saving.',
    inputSchema: draftSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'grantt_analyze_draft',
    description: 'Inspect a saved draft by review URL or ID. View Critical Path, working-day float, milestones or activities overlapping a lookahead window.',
    inputSchema: analyzeDraftSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'grantt_compare_drafts',
    description: 'Compare baseline and candidate drafts by WBS. Report finish movement and changes to tasks, dates, durations and dependencies. Keep WBS numbers stable for matching.',
    inputSchema: compareDraftSchema,
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];
const json = (value, status = 200, extraHeaders = {}) => Response.json(value, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...extraHeaders },
});
const rpcResult = (id, result) => json({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => json({ jsonrpc: '2.0', id, error: { code, message } });
const toolResult = (id, text, data) => rpcResult(id, {
  content: [{ type: 'text', text }],
  ...(data === undefined ? {} : { structuredContent: data }),
});
const toolError = (id, text) => rpcResult(id, { isError: true, content: [{ type: 'text', text }] });

async function requestBody(request) {
  if (Number(request.headers.get('Content-Length')) > MAX_REQUEST_BYTES || !request.body) throw new Error();
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let data = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new Error();
      }
      data += decoder.decode(value, { stream: true });
    }
    return JSON.parse(data + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

async function draftKey(userId, id) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(userId));
  const owner = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return 'ai-drafts/' + owner + '/' + id + '.json';
}

function draftIdFrom(reference) {
  if (typeof reference === 'string' && reference.length <= 2048) {
    if (UUID.test(reference)) return reference.toLowerCase();
    try {
      const id = new URL(reference).searchParams.get('aiDraft');
      if (id && UUID.test(id)) return id.toLowerCase();
    } catch {
      // Leave invalid references to the error below.
    }
  }
  throw new Error('Provide the Grantt draft ID or review URL.');
}

async function loadDraft(env, user, id) {
  try {
    const object = await env.BUCKET.get(await draftKey(user, id));
    return object ? await object.json() : null;
  } catch {
    throw new Error('Grantt draft storage is temporarily unavailable.');
  }
}

async function requireDraft(env, user, reference) {
  const draft = await loadDraft(env, user, draftIdFrom(reference));
  if (!draft) throw new Error('Draft not found in this Grantt workspace.');
  return draft;
}

export async function readAiDraft(request, env, url) {
  const user = request.headers.get('oai-authenticated-user-id');
  if (!user) return json({ error: 'sign_in_required' }, 401);
  if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' });
  const id = url.pathname.slice('/api/ai-drafts/'.length);
  if (!UUID.test(id)) return json({ error: 'draft_not_found' }, 404);
  try {
    const draft = await loadDraft(env, user, id.toLowerCase());
    return draft ? json(draft) : json({ error: 'draft_not_found' }, 404);
  } catch {
    return json({ error: 'storage_unavailable' }, 503);
  }
}

export async function granttMcp(request, env, siteUrl) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
  let message;
  try {
    message = await requestBody(request);
  } catch {
    return rpcError(null, -32700, 'Invalid JSON or request exceeds the 256 KiB limit.');
  }
  if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string' ||
      (message.id != null && !['number', 'string'].includes(typeof message.id)))
    return rpcError(null, -32600, 'Invalid Request');
  if (!Object.hasOwn(message, 'id')) return new Response(null, { status: 202 });
  const { id, method, params } = message;
  if (method === 'server/discover') return rpcResult(id, { supportedVersions: ['2026-07-28'], capabilities: { tools: {} } });
  if (method === 'initialize') return rpcResult(id, {
    protocolVersion: MCP_VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : MCP_VERSIONS[0],
    capabilities: { tools: {} }, serverInfo: { name: 'Grantt Project Planner', version: '1.1.0' },
  });
  if (method === 'ping') return rpcResult(id, {});
  if (method === 'tools/list') return rpcResult(id, { tools: toolset });
  if (method !== 'tools/call') return rpcError(id, -32601, 'Method not found');
  if (params?.name === 'grantt_planning_rules') return toolResult(id, [
    'Grantt calculates project dates from calendar-day durations and typed predecessor links.',
    'Order WBS rows by outline. Put durations and dependencies on leaf tasks. Use 0 days for a milestone.',
    'Use confirmed dates and carry assumptions about access, work crews and procurement lead times in the assumptions list.',
    'Use grantt_preview_plan to check a proposal before saving it.',
    'Call grantt_create_draft, share the review URL and let the user apply the draft in Grantt.',
    'Use grantt_analyze_draft or grantt_compare_drafts with review URLs or draft IDs.',
  ].join(' '));
  if (!toolset.some(tool => tool.name === params?.name)) return rpcError(id, -32602, 'Unknown tool');

  const user = request.headers.get('oai-authenticated-user-id');
  if (!user) return toolError(id, 'Sign in to Grantt to use workspace draft tools.');
  const options = params.arguments ?? {};
  let draft;
  try {
    if (params.name === 'grantt_preview_plan') {
      const result = previewDraft(prepareDraft(options));
      return toolResult(id, 'Schedule checks passed. ' + JSON.stringify(result), result);
    }
    if (params.name === 'grantt_analyze_draft') {
      const saved = await requireDraft(env, user, options.draft);
      const result = analyzeDraft(saved, options);
      return toolResult(id, JSON.stringify(result), result);
    }
    if (params.name === 'grantt_compare_drafts') {
      const [baseline, candidate] = await Promise.all([
        requireDraft(env, user, options.baseline),
        requireDraft(env, user, options.candidate),
      ]);
      const result = compareDrafts(baseline, candidate, options);
      return toolResult(id, JSON.stringify(result), result);
    }
    draft = prepareDraft(options);
  } catch (error) {
    return toolError(id, error.message);
  }
  const draftId = crypto.randomUUID();
  try {
    const key = await draftKey(user, draftId);
    await env.BUCKET.put(key, JSON.stringify(draft), { httpMetadata: { contentType: 'application/json' } });
  } catch {
    return toolError(id, 'Grantt could not save the draft. Try again later.');
  }
  const review = new URL('/', siteUrl);
  review.searchParams.set('aiDraft', draftId);
  const finish = iso(draft.finish);
  const target = draft.targetFinish === null ? null : iso(draft.targetFinish);
  const summary = 'Grantt draft ready for review. Calculated finish: ' + finish +
    (target ? ' (target: ' + target + ')' : '') + '. Open: ' + review.href;
  return toolResult(id, summary, { draftId, reviewUrl: review.href, taskCount: draft.model.tasks.length, finish, targetFinish: target });
}
