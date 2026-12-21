import {createHash} from 'node:crypto';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';

// Render the schedule mark at native launcher sizes, without external assets.
function icon(size){
  const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b};
  function chunk(tag,bytes){
    const data=Buffer.concat([Buffer.from(tag),bytes]);
    let crc=-1;
    for(const byte of data){
      crc^=byte;
      for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    return Buffer.concat([uint(bytes.length),data,uint(~crc)]);
  }
  const stride=size*3+1,raw=Buffer.alloc(stride*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)*100/size,v=(y+.5)*100/size;
    const bar=(left,right,mid)=>Math.hypot(Math.max(left-u,0,u-right),v-mid)<5;
    const color=bar(28,51,32)?0xffffff:bar(39,68,50)?0x87e3d6:bar(55,72,68)?0xffffff:0x1454b8;
    raw.writeUIntBE(color,y*stride+1+3*x,3);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([uint(size),uint(size),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}

export async function buildOffline(output,home){
  for(const size of [180,192,512])await writeFile(new URL('plan-'+size+'.png',output),icon(size));
  const dist=new URL('../dist/',import.meta.url);
  const files=(await readdir(dist,{withFileTypes:true})).filter(f=>f.isFile()&&/\.(m?js|css|webmanifest)$/.test(f.name)).map(f=>f.name);
  files.push('schedule-template.xlsx','curve-report.xlsx','plan-180.png','plan-192.png','plan-512.png');
  const hash=createHash('sha256');
  const worker=await readFile(new URL('offline-worker.js',import.meta.url),'utf8');
  hash.update(worker).update(await readFile(new URL(home,output))).update(await readFile(new URL('../api/newman-site.mjs',import.meta.url)));
  for(const name of files.sort())hash.update(name).update(await readFile(new URL(name,output)));
  const release={version:hash.digest('hex').slice(0,20),paths:['/',...files.map(name=>'/'+name)]};
  await writeFile(new URL('sw.js',output),worker.replace('const release=BUILD_ASSETS;', 'const release='+JSON.stringify(release)+';'));
}
