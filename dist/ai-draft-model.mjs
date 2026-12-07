import { calculate, day, iso, MAX_LEVEL, outline, parseDeps } from './schedule.mjs';

const MAX_DRAFT_TASKS = 250;
const dateSchema = { type: 'string', format: 'date', description: 'Gregorian date in YYYY-MM-DD format.' };
export const draftSchema = {
  type: 'object', additionalProperties: false, required: ['title', 'start', 'tasks'],
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 180 },
    start: dateSchema,
    targetFinish: { ...dateSchema, description: 'Optional handover target for comparison to the calculated finish.' },
    nonWorkingWeekdays: { type: 'array', maxItems: 6, uniqueItems: true, items: { type: 'integer', minimum: 0, maximum: 6 },
      description: '0 = Sunday … 6 = Saturday. Defaults to [0, 6].' },
    holidays: { type: 'array', maxItems: 180, items: dateSchema },
    assumptions: { type: 'array', maxItems: 20, items: { type: 'string', minLength: 1, maxLength: 500 } },
    tasks: {
      type: 'array', minItems: 1, maxItems: MAX_DRAFT_TASKS,
      items: {
        type: 'object', additionalProperties: false, required: ['wbs', 'name'],
        properties: {
          wbs: { type: 'string', description: 'Sequential WBS numbering in outline order, such as 1, 1.1, 1.2, 2.' },
          name: { type: 'string', minLength: 1, maxLength: 300 },
          calendarDays: { type: 'integer', minimum: 0, maximum: 3650,
            description: 'Inclusive calendar-day duration. Use 0 for a milestone and omit for summary rows.' },
          predecessors: { type: 'string', maxLength: 1500,
            description: 'Comma-separated WBS links with an explicit FS, SS, FF or SF type. Example: 1.1FS, 2.1SS+2. Default lag unit is working days; append cd for calendar days.' },
          fixedStart: { ...dateSchema, description: 'Optional confirmed date for a leaf task with a fixed start.' },
        },
      },
    },
  },
};

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isArray = (value, max) => Array.isArray(value) && value.length <= max;
const isInt = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

function toDay(value, label) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = day(value);
    if (isInt(date, -25567, 2932896) && iso(date) === value) return date;
  }
  throw new Error(label + ' must be a valid date in YYYY-MM-DD format.');
}

export function prepareDraft(input) {
  if (!isRecord(input) || !isText(input.title, 180) ||
      !isArray(input.tasks, MAX_DRAFT_TASKS) || !input.tasks.length)
    throw new Error('Provide a title and 1–250 tasks.');

  const start = toDay(input.start, 'Project start');
  const targetFinish = input.targetFinish === undefined ? null : toDay(input.targetFinish, 'Target finish');
  if (targetFinish !== null && targetFinish < start) throw new Error('Target finish precedes the project start.');

  const weekend = input.nonWorkingWeekdays ?? [0, 6];
  if (!isArray(weekend, 6) || !weekend.every(value => isInt(value, 0, 6)) || new Set(weekend).size !== weekend.length)
    throw new Error('Provide up to six distinct non-working weekdays numbered 0–6.');
  const holidayDates = input.holidays ?? [];
  if (!isArray(holidayDates, 180)) throw new Error('Provide up to 180 holiday dates.');
  const holidays = [...new Set(holidayDates.map(value => toDay(value, 'Holiday')))].map(date => ({ date, name: 'Project holiday' }));
  const assumptions = input.assumptions ?? [];
  if (!isArray(assumptions, 20) || !assumptions.every(note => isText(note, 500)))
    throw new Error('Provide up to 20 assumptions of 500 characters each.');

  const stack = [];
  const tasks = input.tasks.map(item => {
    if (!isRecord(item) || typeof item.wbs !== 'string' ||
        !/^[1-9]\d{0,2}(?:\.[1-9]\d{0,2}){0,7}$/.test(item.wbs) || !isText(item.name, 300))
      throw new Error('Each row needs a valid WBS and task name.');
    const path = item.wbs.split('.');
    const parentWbs = path.slice(0, -1).join('.');
    const parent = stack[path.length - 2];
    if (path.length > MAX_LEVEL || (parentWbs && parent?.wbs !== parentWbs))
      throw new Error('Place WBS ' + item.wbs + ' immediately within its parent outline.');

    const id = crypto.randomUUID();
    const manual = item.fixedStart === undefined ? null : toDay(item.fixedStart, 'Fixed start of WBS ' + item.wbs);
    if (manual !== null && manual < start) throw new Error('Fixed start precedes the project start at WBS ' + item.wbs + '.');
    stack.splice(path.length - 1, stack.length, { id, wbs: item.wbs });
    return { id, parent: parentWbs ? parent.id : null, name: item.name.trim(), lead: '', phase: false,
      duration: item.calendarDays ?? null, mode: manual === null ? 'Auto' : 'Manual', manual, progress: null, deps: [] };
  });

  const tree = outline(tasks);
  for (const [index, row] of tree.rows.entries()) {
    const inputRow = input.tasks[index];
    const predecessors = inputRow.predecessors ?? '';
    if (row.wbs !== inputRow.wbs) throw new Error('Expected WBS ' + row.wbs + ' where the draft has ' + inputRow.wbs + '.');
    if (typeof predecessors !== 'string' || predecessors.length > 1500) throw new Error('Invalid predecessor text at WBS ' + row.wbs + '.');
    if (row.children.length) {
      if (inputRow.calendarDays !== undefined || predecessors.trim() || row.task.manual !== null)
        throw new Error('Place duration, predecessors and fixed starts on leaf tasks only, at WBS ' + row.wbs + '.');
      continue;
    }
    if (!isInt(row.task.duration, 0, 3650)) throw new Error('Provide calendarDays (0–3650) at WBS ' + row.wbs + '.');
    const links = parseDeps(predecessors, tree.byWbs);
    if (links.some(link => link.invalid || !link.id || !link.type || link.id === row.task.id))
      throw new Error('Check the predecessor WBS and explicit link type at WBS ' + row.wbs + '.');
    row.task.deps = links;
  }

  const model = { title: input.title.trim(), file: '', sheet: '', start, weekend, holidays, tasks };
  const plan = calculate(model);
  const issue = plan.rows.find(row => row.issues.length || row.start == null || row.end == null);
  if (issue) throw new Error('Resolve the scheduling issue at WBS ' + issue.wbs + ' (' + issue.task.name + '): ' +
    (issue.cycle ? 'circular dependency' : issue.issues[0] ?? 'no calculated dates'));
  const beforeStart = plan.rows.find(row => row.start < start);
  if (beforeStart) throw new Error('The links place WBS ' + beforeStart.wbs + ' before the project start.');
  const finish = Math.max(...plan.rows.map(row => row.end));
  if (finish > 2932896) throw new Error('The scheduled finish exceeds the supported date range.');
  return { model, finish, targetFinish, assumptions: assumptions.map(note => note.trim()) };
}
