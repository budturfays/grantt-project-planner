import assert from 'node:assert/strict';
import {roomRequest} from '../worker/rooms.mjs';
const db=new Map();
const BUCKET={
  async get(k){const o=db.get(k);return o?{etag:o.tag,json:async()=>JSON.parse(o.data)}:null},
  async put(k,data,{onlyIf}){
    const old=db.get(k);
    if(onlyIf.etagDoesNotMatch&&old||onlyIf.etagMatches&&onlyIf.etagMatches!==old?.tag)return null;
    db.set(k,{data,tag:crypto.randomUUID()});return true;
  }
};
async function call(method,id,key,payload,status=200){
  const url=new URL('https://localhost/api/rooms'+(id?'/'+id:''));
  const headers={'oai-authenticated-user-id':'workspace','content-type':'application/json'};
  if(key)headers['x-room-key']=key;
  const res=await roomRequest(new Request(url,{headers,method,body:JSON.stringify(payload)}),{BUCKET},url);
  assert.equal(res.status,status);
  return res.status===204?null:res.json();
}
const model={title:'Test',weekend:[],holidays:[],tasks:[{id:'a',name:'A',mode:'Auto',deps:[],description:'private-note'}],timeLogs:[]};
const created=await call('POST','',null,{model},201);
const {ownerKey,room,invites:{viewer,editor,reviewer}}=created;
const get=(key,status)=>call('GET',room,key,undefined,status);
const put=(key,payload,status)=>call('PUT',room,key,payload,status);
await get(null,403);
await get(crypto.randomUUID(),403);
const read=await get(viewer);
assert.ok(read.schedule&&!read.model&&!read.keys&&!read.invites&&!read.audit);
assert.ok(!JSON.stringify(read).includes('private-note'));
assert.ok(!(await get(editor)).invites);
await put(viewer,{version:1,model},403);
await put(reviewer,{version:1,model},403);
await put(editor,{version:1,action:'rotate',target:'viewer'},403);
await put(editor,{version:1,action:'submit'});
await put(ownerKey,{version:2,action:'approve'},403);
await put(reviewer,{version:2,action:'return'},400);
await put(reviewer,{version:2,action:'return',note:'Check dates'});
await put(editor,{version:3,action:'submit'});
const stale=await put(reviewer,{version:2,action:'approve'},409);
assert.ok(!stale.model&&!stale.keys);
await put(reviewer,{version:4,action:'approve'});
assert.equal((await get(viewer)).status,'Approved');
model.tasks[0].name='Revised';
await put(editor,{version:5,model,status:'Approved',audit:[]});
const edited=await get(ownerKey);
assert.equal(edited.status,'Draft');
assert.equal(edited.audit.length,6);
assert.equal(edited.audit.at(-1).changed,1);
const rotated=await put(ownerKey,{version:6,action:'rotate',target:'editor'});
await get(editor,403);
await get(rotated.invites.editor);
const legacy=crypto.randomUUID();
db.set('schedules/'+legacy+'.json',{data:JSON.stringify({room:legacy,version:1,model}),tag:'legacy'});
await call('GET',legacy);
await call('PUT',legacy,null,{version:1,model});
console.log('Room access, decisions, audit and legacy checks passed');
