import assert from 'node:assert/strict';
import {calculate,day} from '../dist/schedule.mjs';
import {criticalPath} from '../dist/critical-path.mjs';
import {analyzePaths,pathSelection} from '../dist/path-report.mjs';

const start=day('2027-01-04');
const task=(id,duration,...pred)=>({id,name:id,duration,mode:'Auto',parent:null,deps:pred.map(id=>({id,type:'FS',lag:0}))});
function run(tasks,days=3,settings={}){
  const plan=calculate({tasks,start,weekend:[],holidays:[],...settings});
  const path=criticalPath(plan.rows,plan.calendar);
  return {path,...analyzePaths(plan.rows,path,days)};
}
const mep=[task('design',3),task('order',10,'design'),task('supports',5,'design'),
  task('install',7,'order','supports'),task('test',2,'install')];
const a=run(mep);
assert.equal(a.finish-start+1,22);
assert.deepEqual(a.longest,new Set(['design','order','install','test']));
assert.deepEqual(a.longest,a.path.tasks);
assert.equal(a.path.float.get('supports').work,5);
assert.equal(a.near.size,0);
const selected=(mode,days=3)=>pathSelection(a.scheduled,a.path,days,mode).visible.map(r=>r.task.id);
assert.deepEqual(selected('near'),[]);
assert.deepEqual(selected('near',5),['supports']);
assert.deepEqual(selected('longest'),['design','order','install','test']);
assert.deepEqual(selected('critical'),selected('longest'));
assert.deepEqual(selected('risk',5),selected('all'));
assert.deepEqual(run(mep,5).near,new Set(['supports']));
assert.equal(a.path.limiting.get('supports').target.task.id,'install');
const tie=run([task('a',2),task('b',2),task('c',2,'a','b')]);
assert.deepEqual(tie.longest,new Set(['a','b','c']));
const due=run([task('end',10),task('a',2),{...task('b',2,'a'),finishLimit:start+2}]);
assert.deepEqual(due.longest,new Set(['end']));
assert.equal(due.path.float.get('a').days,-1);
assert.equal(due.path.float.get('b').days,-1);
// Working float counts days between scheduled start and latest start.
const weekend=run([task('a',5),task('b',7)],3,{start:day('2027-01-08'),weekend:[0,6]});
assert.equal(weekend.path.float.get('a').work,0);
assert(weekend.path.tasks.has('a')&&!weekend.near.has('a'));
const manual=run([task('a',2),{...task('b',2,'a'),mode:'Manual',manual:start+2}]);
assert.deepEqual(manual.longest,new Set(['b']));
const phase=run([{...task('p',1),phase:true},{...task('a',3),parent:'p'},{...task('b',1),parent:'p'},task('c',1,'p')]);
assert.deepEqual(phase.longest,new Set(['a','c']));
assert.equal(run([]).finish,null);
assert.equal(run([task('a',1,'b'),task('b',1,'a')]).scheduled.length,0);
for(const [type,lag] of [['FS',-1],['SS',1],['FF',2],['SF',4]]){
  const result=run([task('a',2),{...task('b',3),deps:[{id:'a',type,lag}]}]);
  assert.deepEqual(result.longest,new Set(['a','b']),type);
}
const delayed=run([task('a',1),{...task('b',2,'a'),startFloor:start+6}]);
assert.deepEqual(delayed.longest,new Set(['b']));
const holiday=run([task('a',1),task('b',1,'a')],3,{holidays:[{date:start+1}]});
assert.equal(holiday.finish,start+2);
assert.equal(holiday.drivers.get('a').has('2'),true);
console.log('Path analysis checks passed');
