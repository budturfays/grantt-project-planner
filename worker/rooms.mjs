const MAX_BODY_BYTES = 4 * 1024 * 1024;
const ROOM_ID = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;
const safeId = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const shortText = (value, max) => typeof value === "string" && value.length <= max;
const list = (value, max) => Array.isArray(value) && value.length <= max;
const integerBetween = (value, lo, hi) => Number.isSafeInteger(value) && value >= lo && value <= hi;
const validDay = value => integerBetween(value, -25569, 2932896);
const validProgress = value => Number.isFinite(value) && value >= 0 && value <= 1;
const numberBetween = (value,lo,hi) => Number.isFinite(value) && value >= lo && value <= hi;
const optional = (value, check) => value == null || check(value);
const validWbs = value => shortText(value, 90) && /^\d+(?:\.\d+)*$/.test(value);

function validDependency(link) {
  if (!record(link)) return false;
  if (link.invalid === true) return shortText(link.token, 500);
  return optional(link.id, safeId) && optional(link.wbs, validWbs) &&
    (link.id != null || link.wbs != null) && integerBetween(link.lag, -36500, 36500) &&
    optional(link.type,v=>["FS","SS","FF","SF"].includes(v)) && optional(link.unit,v=>v==="calendar");
}

function delivery(m){
  return record(m)&&shortText(m.item,140)&&['To order','Ordered','In transit','Received'].includes(m.state)&&
    (m.date===''||(/^\d{4}-\d\d-\d\d$/.test(m.date)&&Number.isFinite(Date.parse(m.date))));
}
function validSchedule(model) {
  if (!record(model) || !shortText(model.title, 220) || !optional(model.start, validDay) ||
      !list(model.tasks, 700) || !list(model.weekend, 7) || !list(model.holidays, 2048)) return false;
  if (!model.weekend.every(day => integerBetween(day, 0, 6)) ||
      new Set(model.weekend).size !== model.weekend.length) return false;
  if (!model.holidays.every(h => record(h) && validDay(h.date) && shortText(h.name, 300))) return false;
  if (!optional(model.calendars, items => list(items,700) && items.every(c =>
    record(c) && safeId(c.id) && shortText(c.name,300) && list(c.weekend,7) &&
    c.weekend.every(d=>integerBetween(d,0,6)) && new Set(c.weekend).size===c.weekend.length &&
    list(c.dates,2048) && c.dates.every(validDay) && optional(c.inherit,v=>typeof v==='boolean')))) return false;
  const levels = new Map();
  for (const task of model.tasks) {
    if (!record(task) || !safeId(task.id) || levels.has(task.id) ||
        !shortText(task.name, 2000) || !shortText(task.lead ?? "", 2000) ||
        !["Auto", "Manual"].includes(task.mode) || !optional(task.manual, validDay) ||
        !optional(task.progress, validProgress) || !optional(task.duration, v => integerBetween(v, 0, 1000000)) ||
        !list(task.deps, 700) || !task.deps.every(validDependency)) return false;
    if (!optional(task.priority,v=>["","P0","P1","P2","P3","P4"].includes(v)) ||
        !optional(task.actualStart,validDay)||!optional(task.actualFinish,v=>validDay(v)&&task.actualStart!=null&&v>=task.actualStart)||
        !optional(task.delivery,delivery)||!optional(task.deliveries,items=>list(items,50)&&items.every(delivery))||
        !optional(task.estimatedHours,v=>numberBetween(v,0,100000)) ||
        !optional(task.description,v=>shortText(v,4000)) ||
        !optional(task.owners,v=>Array.isArray(v)&&v.every(n=>shortText(n,400))) ||
        !optional(task.comments,v=>Array.isArray(v)&&v.every(c=>record(c)&&shortText(c.author,60)&&shortText(c.text,1500)&&optional(c.id,safeId)&&optional(c.editorId,safeId))) ||
        !optional(task.attachments,v=>Array.isArray(v)&&v.every(f=>record(f)&&shortText(f.name,260)&&shortText(f.bytes,699052)&&/^[A-Za-z0-9+/]*={0,2}$/.test(f.bytes)))) return false;
    const level = task.parent == null ? 1 : (levels.get(task.parent) ?? 99) + 1;
    if (level > 8) return false;
    levels.set(task.id, level);
  }
  if(!optional(model.resources,resources=>record(resources)&&Object.entries(resources).every(([name,item])=>name.length>0&&shortText(name,140)&&record(item)&&numberBetween(item.hoursPerDay,0,24)))||
     !optional(model.timeLogs,logs=>list(logs,5000)&&logs.every(log=>record(log)&&safeId(log.id)&&safeId(log.taskId)&&
       shortText(log.taskName,2000)&&shortText(log.person,140)&&validDay(log.date)&&numberBetween(log.hours,.25,24)&&numberBetween(log.rate,0,1000000))))return false;
  if (model.activity!=null&&(!record(model.activity)||!Object.entries(model.activity).every(([key,e])=>safeId(key)&&record(e)&&safeId(e.id)&&shortText(e.name,2000)&&shortText(e.actor,60)&&shortText(e.at,45)&&Number.isFinite(Date.parse(e.at))&&list(e.changes,20)&&e.changes.every(c=>record(c)&&shortText(c.field,60)&&shortText(c.from,2000)&&shortText(c.to,2000)))))return false;
  if (model.history != null && (!list(model.history, 100000) || !model.history.every(p =>
    record(p) && validDay(p.date) && validProgress(p.value) &&
    (p.phases == null || (record(p.phases) && Object.entries(p.phases).every(([id,v]) => safeId(id) && validProgress(v))))))) return false;
  if (model.revisions != null && (!list(model.revisions, 10000) || !model.revisions.every(r =>
    record(r) && safeId(r.id) && shortText(r.name, 90) && shortText(r.note ?? "", 1500) &&
    shortText(r.createdAt, 45) && Number.isFinite(Date.parse(r.createdAt)) && list(r.rows, 700) &&
    r.rows.every(row => record(row) && safeId(row.id) && validWbs(row.wbs) && shortText(row.name, 2000) &&
      optional(row.start, validDay) && optional(row.end, validDay) && optional(row.progress, validProgress))))) return false;
  return true;
}

const headers = {
  "Cache-Control": "private, no-store",
  "Content-Type": "application/json; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers });
const error = (code, status) => json({ error: code }, status);

async function readBody(request, validate = body => record(body) && validSchedule(body.model)) {
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) return { error: error("too_large", 413) };
  const reader = request.body?.getReader();
  if (!reader) return { error: error("invalid_body", 400) };
  let size = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return { error: error("too_large", 413) };
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    const body = JSON.parse(chunks.join(""));
    if (validate(body)) return { body };
  } catch {
    return { error: error("invalid_body", 400) };
  } finally {
    reader.releaseLock();
  }
  return { error: error("invalid_model", 400) };
}

function author(request) {
  if (!request.headers.get("oai-authenticated-user-id")) return null;
  const name = request.headers.get("oai-authenticated-user-full-name");
  if (name && request.headers.get("oai-authenticated-user-full-name-encoding") === "percent-encoded-utf-8") {
    try { return decodeURIComponent(name).trim().slice(0, 160) || "Team member"; } catch { /* Read the fallback email. */ }
  }
  return request.headers.get("oai-authenticated-user-email")?.slice(0, 254) || "Team member";
}

const roles=['owner','editor','reviewer','viewer'];
const newKey=()=>crypto.randomUUID();
function publicRoom(state,role){
  if(!state.keys)return state;
  const {room,version,updatedAt,updatedBy,status,audit,model,keys}=state;
  const result={room,version,updatedAt,updatedBy,status,role};
  if(role==='owner')result.invites={editor:keys.editor,reviewer:keys.reviewer,viewer:keys.viewer};
  if(role!=='viewer')result.audit=audit;
  if(role==='owner'||role==='editor')result.model=model;
  else {
    // Read-only clients only receive scheduling fields.
    const {title,start,weekend,holidays,calendars,tasks}=model;
    result.schedule={title,start,weekend,holidays:holidays.map(({date})=>({date})),
      calendars:calendars?.map(({id,weekend,dates,inherit})=>({id,weekend,dates,inherit})),
      tasks:tasks.map(({id,parent,phase,name,mode,manual,duration,progress,levelStart,startFloor,finishLimit,calendarId,deps})=>
        ({id,parent,phase,name,mode,manual,duration,progress,levelStart,startFloor,finishLimit,calendarId,
          deps:deps.map(d=>d.invalid===true?{invalid:true,token:'?'}:
            {id:d.id,wbs:d.wbs,type:d.type,unit:d.unit,lag:d.lag})}))};
  }
  return result;
}
function changedTasks(a,b){
  const prior=new Map(a.map(t=>[t.id,JSON.stringify(t)]));
  let count=0;
  for(const t of b){
    if(prior.get(t.id)!==JSON.stringify(t))count++;
    prior.delete(t.id);
  }
  return count+prior.size;
}
export async function roomRequest(request,env,url){
  const authorName=author(request);
  if(!authorName)return error('sign_in_required',401);
  if(url.pathname==='/api/reports'||url.pathname.startsWith('/api/reports/'))return reportRequest(request,env,url);
  const creating=url.pathname==='/api/rooms';
  const room=creating?newKey():url.pathname.split('/')[3];
  if(!creating&&(!ROOM_ID.test(room)||url.pathname!=='/api/rooms/'+room))return error('room_not_found',404);
  const bucket=env.BUCKET;
  if(!bucket)return error('storage_unavailable',503);
  const key='schedules/'+room+'.json';
  const current=creating?null:await bucket.get(key);
  if(!creating&&!current)return error('room_not_found',404);
  const last=current?await current.json():null;
  const role=creating?'owner':last.keys?roles.find(r=>last.keys[r]===request.headers.get('x-room-key')):'legacy';
  if(!role)return error('access_denied',403);
  if(!creating&&request.method==='GET'){
    if(url.searchParams.get('since')===String(last.version))return new Response(null,{status:204,headers});
    return json(publicRoom(last,role));
  }
  if(request.method!==(creating?'POST':'PUT'))return error('method_not_allowed',405);
  const origin=request.headers.get('origin');
  if((origin&&origin!==url.origin)||request.headers.get('sec-fetch-site')==='cross-site')return error('wrong_origin',403);
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return error('json_required',415);
  const input=await readBody(request,record);
  if(input.error)return input.error;
  const {model,version,action='save',note='',target}=input.body;
  if(!shortText(note,400))return error('invalid_note',400);
  const edit=['owner','editor','legacy'].includes(role);
  if(action==='save'){
    if(!edit)return error('access_denied',403);
    if(!validSchedule(model)||model.cashEntries!=null)return error('invalid_model',400);
  }else{
    if(creating||!last.keys)return error('access_denied',403);
    if(action==='submit'){
      if(!edit||!['Draft','Changes requested'].includes(last.status))return error('access_denied',403);
    }else if(action==='approve'||action==='return'){
      if(role!=='reviewer'||last.status!=='In review')return error('access_denied',403);
      if(action==='return'&&!note.trim())return error('note_required',400);
    }else if(action==='rotate'){
      if(role!=='owner'||!roles.slice(1).includes(target))return error('access_denied',403);
    }else return error('invalid_action',400);
  }
  if(!creating&&version!==last.version)return json({...publicRoom(last,role),error:'conflict'},409);
  const updatedAt=new Date().toISOString();
  const state={room,version:creating?1:version+1,updatedAt,updatedBy:role==='legacy'?authorName:role,
    model:action==='save'?model:last.model};
  if(role!=='legacy'){
    state.keys=creating?Object.fromEntries(roles.map(r=>[r,newKey()])):last.keys;
    if(action==='rotate')state.keys[target]=newKey();
    state.status=action==='rotate'?last.status:({save:'Draft',submit:'In review',approve:'Approved',return:'Changes requested'})[action];
    const event={version:state.version,at:updatedAt,role,action:creating?'create':action,status:state.status,note:note.trim()};
    if(action==='rotate')event.target=target;
    if(action==='save'&&!creating)event.changed=changedTasks(last.model.tasks,model.tasks);
    state.audit=[...(last?.audit??[]).slice(-99),event];
  }
  const stored=await bucket.put(key,JSON.stringify(state),{
    onlyIf:creating?{etagDoesNotMatch:'*'}:{etagMatches:current.etag},
    customMetadata:{version:String(state.version)},httpMetadata:{contentType:'application/json; charset=utf-8'}
  });
  if(!stored){
    if(creating)return error('room_create_retry',503);
    const fresh=await (await bucket.get(key)).json();
    if(fresh.keys&&fresh.keys[role]!==request.headers.get('x-room-key'))return error('access_denied',403);
    return json({...publicRoom(fresh,role),error:'conflict'},409);
  }
  const result=publicRoom(state,role);
  delete result.model;
  if(creating)result.ownerKey=state.keys.owner;
  return json(result,creating?201:200);
}

function reportRow(row) {
  return record(row) && validWbs(row.wbs) && shortText(row.name, 2000) &&
    validDay(row.end) && optional(row.progress, validProgress);
}

function reportPoints(points) {
  return list(points, 3000) && points.every(point =>
    Array.isArray(point) && point.length === 2 && validDay(point[0]) && validProgress(point[1]));
}

function validReport(body) {
  return record(body) && shortText(body.title, 220) && shortText(body.revision, 90) &&
    validDay(body.date) && optional(body.planned, validProgress) && optional(body.actual, validProgress) &&
    list(body.milestones, 700) && body.milestones.every(reportRow) &&
    list(body.lookahead, 700) && body.lookahead.every(reportRow) &&
    reportPoints(body.curve) && reportPoints(body.recorded);
}

async function reportRequest(request, env, url) {
  const bucket = env.BUCKET;
  if (!bucket) return error("storage_unavailable", 503);
  if (url.pathname !== "/api/reports") {
    const id = url.pathname.slice("/api/reports/".length);
    if (!ROOM_ID.test(id)) return error("report_not_found", 404);
    if (request.method !== "GET") return error("method_not_allowed", 405);
    const snapshot = await bucket.get("reports/" + id + ".json");
    return snapshot ? new Response(snapshot.body, { headers }) : error("report_not_found", 404);
  }
  if (request.method !== "POST") return error("method_not_allowed", 405);
  const origin = request.headers.get("origin");
  if ((origin && origin !== url.origin) || request.headers.get("sec-fetch-site") === "cross-site")
    return error("wrong_origin", 403);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    return error("json_required", 415);
  const input = await readBody(request, validReport);
  if (input.error) return input.error;
  const { title, revision, date, planned, actual, milestones, lookahead, curve, recorded } = input.body;
  const copyRows = rows => rows.map(({wbs, name, end, progress}) => ({wbs, name, end, progress}));
  const snapshot = { title, revision, date, planned, actual, curve, recorded,
    milestones:copyRows(milestones), lookahead:copyRows(lookahead) };
  const id = crypto.randomUUID();
  const stored = await bucket.put("reports/" + id + ".json", JSON.stringify(snapshot), { onlyIf:{etagDoesNotMatch:"*"} });
  return stored ? json({ id }, 201) : error("report_create_retry", 503);
}
