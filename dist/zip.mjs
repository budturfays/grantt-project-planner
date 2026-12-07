const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
const table=Uint32Array.from({length:256},(_,v)=>{
  for(let n=0;n<8;n++) v=v&1?(v>>>1)^0xedb88320:v>>>1;
  return v;
});
const crc32=bytes=>{
  let crc=0xffffffff;
  for(const b of bytes) crc=(crc>>>8)^table[(crc^b)&255];
  return (crc^0xffffffff)>>>0;
};
const view=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
const broken=()=>new Error('เปิดไฟล์ Excel ไม่ได้ กรุณาเลือกไฟล์ .xlsm ที่สมบูรณ์และไม่ได้เข้ารหัส');
export class Zip {
  constructor(buffer) {
    this.entries=new Map();this.changes=new Map();
    const bytes=new Uint8Array(buffer),d=view(bytes);
    const get16=offset=>d.getUint16(offset,true),get32=offset=>d.getUint32(offset,true);
    const earliest=Math.max(0,bytes.length-65557);
    let end=bytes.length-22;
    while(end>=earliest&&(get32(end)!==0x06054b50||end+22+get16(end+20)!==bytes.length)) end--;
    if(end<earliest||get16(end+4)||get16(end+6)||get16(end+10)>3000) throw broken();
    let pointer=get32(end+16);
    for(let i=0;i<get16(end+10);i++) {
      if(pointer+46>end||get32(pointer)!==0x02014b50||get16(pointer+8)&1) throw broken();
      const size=get32(pointer+20),local=get32(pointer+42),nameLength=get16(pointer+28);
      const name=decoder.decode(bytes.subarray(pointer+46,pointer+46+nameLength));
      if(local+30>pointer&&local+30>bytes.length||get32(local)!==0x04034b50||this.entries.has(name)) throw broken();
      const start=local+30+get16(local+26)+get16(local+28);
      if(start+size>bytes.length) throw broken();
      this.entries.set(name,{
        name,bytes:bytes.subarray(start,start+size),method:get16(pointer+10),crc:get32(pointer+16),
        length:get32(pointer+24),time:get32(pointer+12),attrs:get32(pointer+38)
      });
      pointer+=46+nameLength+get16(pointer+30)+get16(pointer+32);
    }
  }
  async text(name) {
    const entry=this.entries.get(name);
    if(!entry||entry.length>30*1024*1024) throw new Error('ส่วนของไฟล์หายไปหรือมีขนาดเกิน 30 MB: '+name);
    let result=entry.bytes;
    if(entry.method===8) {
      const reader=new Blob([result]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      result=new Uint8Array(entry.length);let used=0;
      while(true) {
        const {value,done}=await reader.read();
        if(done) break;
        if(used+value.length>result.length) {await reader.cancel();throw broken();}
        result.set(value,used);used+=value.length;
      }
      if(used!==result.length) throw broken();
    } else if(entry.method!==0) throw broken();
    if(crc32(result)!==entry.crc) throw broken();
    return decoder.decode(result);
  }
  set(name,value) {this.changes.set(name,value);}
  async build(macroEnabled=true) {
    const locals=[],central=[];let pos=0,size=0;
    const paths=new Set([...this.entries.keys(),...this.changes.keys()]);
    for(const path of paths) {
      const item=this.entries.get(path)??{time:0x210000,attrs:0};
      const changed=this.changes.get(path);
      if(changed===null) continue;
      let {bytes,length,method,crc}=item;
      if(changed!==undefined) {
        if(typeof changed==='string') {
          const raw=encoder.encode(changed);
          bytes=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
          length=raw.length;method=8;crc=crc32(raw);
        } else {
          bytes=changed;length=bytes.length;method=0;crc=crc32(bytes);
        }
      }
      const name=encoder.encode(path),local=new Uint8Array(30+name.length),record=new Uint8Array(46+name.length);
      const l=view(local),c=view(record);
      l.setUint32(0,0x04034b50,true);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);
      for(const [h,o] of [[l,0],[c,2]]) {
        h.setUint16(4+o,20,true);h.setUint16(6+o,2048,true);h.setUint16(8+o,method,true);
        h.setUint32(10+o,item.time,true);h.setUint32(14+o,crc,true);
        h.setUint32(18+o,bytes.length,true);h.setUint32(22+o,length,true);h.setUint16(26+o,name.length,true);
      }
      c.setUint32(38,item.attrs,true);c.setUint32(42,pos,true);
      local.set(name,30);record.set(name,46);
      locals.push(local,bytes);central.push(record);pos+=local.length+bytes.length;size+=record.length;
    }
    const end=new Uint8Array(22),h=view(end);
    h.setUint32(0,0x06054b50,true);h.setUint16(8,central.length,true);h.setUint16(10,central.length,true);
    h.setUint32(12,size,true);h.setUint32(16,pos,true);
    return new Blob([...locals,...central,end],{type:macroEnabled?'application/vnd.ms-excel.sheet.macroEnabled.12':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
}
