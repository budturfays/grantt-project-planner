import assert from 'node:assert/strict';
import {packProject,unpackProject} from '../dist/project-backup.mjs';
const model={title:'งานระบบ',weekend:[0,6],holidays:[],start:20500,tasks:[
  {id:'t1',name:'Test',manual:20500,mode:'Manual',duration:5,deps:[],progress:0.2,
    deliveries:[{item:'Valve',state:'Ordered',date:''}],actualStart:20500}],
  cashEntries:[{task:'t1',kind:'budget',cents:2000}],timeLogs:[],revisions:[]};
const file=await packProject(model,null);
assert.deepEqual(await unpackProject(file),{model,archive:null});
const bytes=new Uint8Array(await file.arrayBuffer());
bytes[bytes.length-3]^=1;
await assert.rejects(unpackProject(new Blob([bytes])));
await assert.rejects(unpackProject(file.slice(0,50)));
await assert.rejects(packProject({...model,tasks:[...model.tasks,...model.tasks]},null));
console.log('Backup round trip and damaged backup checks passed');
