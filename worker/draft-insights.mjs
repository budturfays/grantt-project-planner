import { criticalPath } from '../dist/critical-path.mjs';
import { calculate, day, depText, iso, today } from '../dist/schedule.mjs';

const pageOptions = {
  offset: { type: 'integer', minimum: 0, maximum: 500, description: 'Skip this many results. Defaults to 0.' },
  limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Page size. Defaults to 25.' },
};
const draftReference = { type: 'string', description: 'Grantt draft ID or its review URL.' };

export const analyzeDraftSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['draft'],
  properties: {
    draft: draftReference,
    view: { type: 'string', enum: ['critical', 'lookahead', 'milestones', 'all'], description: 'Defaults to critical.' },
    from: { type: 'string', format: 'date', description: 'Lookahead first date in YYYY-MM-DD. Defaults to today in Bangkok.' },
    lookaheadDays: { type: 'integer', minimum: 1, maximum: 90, description: 'Calendar days including the first date. Defaults to 14.' },
    ...pageOptions,
  },
};

export const compareDraftSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['baseline', 'candidate'],
  properties: {
    baseline: draftReference,
    candidate: draftReference,
    ...pageOptions,
  },
};

function boundedInteger(value, fallback, min, max, label) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(label + ' must be an integer between ' + min + ' and ' + max + '.');
  return value;
}

function paginate(rows, options) {
  const offset = boundedInteger(options.offset, 0, 0, 500, 'offset');
  const limit = boundedInteger(options.limit, 25, 1, 50, 'limit');
  const end = offset + limit;
  return { rows: rows.slice(offset, end), offset, total: rows.length, nextOffset: end < rows.length ? end : null };
}

function planSummary(draft, plan, path) {
  const work = plan.rows.filter(row => !row.summary);
  return {
    title: draft.model.title,
    start: iso(draft.model.start),
    finish: iso(draft.finish),
    targetFinish: draft.targetFinish === null ? null : iso(draft.targetFinish),
    targetVarianceCalendarDays: draft.targetFinish === null ? null : draft.finish - draft.targetFinish,
    activityCount: work.length,
    criticalCount: path.tasks.size,
    milestoneCount: work.filter(row => row.duration === 0).length,
    assumptions: draft.assumptions,
  };
}

export function previewDraft(draft) {
  const plan = calculate(draft.model);
  return planSummary(draft, plan, criticalPath(plan.rows, plan.calendar));
}

export function analyzeDraft(draft, options) {
  const view = options.view ?? 'critical';
  if (!['critical', 'lookahead', 'milestones', 'all'].includes(view))
    throw new Error('Choose critical, lookahead, milestones or all.');
  const from = options.from === undefined ? today() : day(options.from);
  if (!Number.isInteger(from) || (options.from !== undefined && iso(from) !== options.from))
    throw new Error('from must be a valid date in YYYY-MM-DD format.');
  const days = boundedInteger(options.lookaheadDays, 14, 1, 90, 'lookaheadDays');
  const through = from + days - 1;
  if (view === 'lookahead' && through > 2932896)
    throw new Error('The lookahead window exceeds the supported date range.');
  const plan = calculate(draft.model);
  const path = criticalPath(plan.rows, plan.calendar);
  let rows = plan.rows.filter(row => !row.summary);
  if (view === 'critical') rows = rows.filter(row => path.tasks.has(row.task.id));
  if (view === 'milestones') rows = rows.filter(row => row.duration === 0);
  if (view === 'lookahead')
    rows = rows.filter(row => row.end >= from && row.start <= through).sort((a, b) => a.end - b.end || a.start - b.start);
  const result = paginate(rows, options);
  return {
    plan: planSummary(draft, plan, path),
    view,
    ...(view === 'lookahead' ? { from: iso(from), through: iso(through) } : {}),
    ...result,
    rows: result.rows.map(row => ({
      wbs: row.wbs, name: row.task.name, start: iso(row.start), finish: iso(row.end),
      calendarDays: row.duration, predecessors: depText(row.task.deps, plan.index),
      critical: path.tasks.has(row.task.id), floatWorkingDays: path.float.get(row.task.id)?.work ?? null,
    })),
  };
}

function scheduleByWbs(draft) {
  const plan = calculate(draft.model);
  return new Map(plan.rows.map(row => [row.wbs, {
    name: row.task.name,
    summary: row.summary,
    start: iso(row.start),
    finish: iso(row.end),
    calendarDays: row.duration,
    predecessors: row.task.deps.map(link => depText([link], plan.index)).sort().join(', '),
    startMode: row.task.mode,
  }]));
}

export function compareDrafts(baseline, candidate, options) {
  const before = scheduleByWbs(baseline);
  const after = scheduleByWbs(candidate);
  const changes = [];
  const counts = { added: 0, removed: 0, changed: 0, unchanged: 0 };
  for (const wbs of new Set([...before.keys(), ...after.keys()])) {
    const previous = before.get(wbs);
    const next = after.get(wbs);
    if (!previous) {
      changes.push({ wbs, status: 'added', after: next });
      counts.added++;
    } else if (!next) {
      changes.push({ wbs, status: 'removed', before: previous });
      counts.removed++;
    } else {
      const fields = Object.keys(previous).filter(key => previous[key] !== next[key]);
      if (fields.length) {
        changes.push({ wbs, status: 'changed', fields, before: previous, after: next });
        counts.changed++;
      } else counts.unchanged++;
    }
  }
  const calendar = draft => [
    [...draft.model.weekend].sort((a, b) => a - b),
    draft.model.holidays.map(holiday => holiday.date).sort((a, b) => a - b),
  ];
  return {
    matchedBy: 'wbs',
    baseline: { title: baseline.model.title, start: iso(baseline.model.start), finish: iso(baseline.finish) },
    candidate: { title: candidate.model.title, start: iso(candidate.model.start), finish: iso(candidate.finish) },
    finishDeltaCalendarDays: candidate.finish - baseline.finish,
    calendarChanged: JSON.stringify(calendar(baseline)) !== JSON.stringify(calendar(candidate)),
    counts,
    ...paginate(changes, options),
  };
}
