// 只读取 XPI 中的 manifest.json，并生成仅含白名单诊断文本的 ZIP；不会解压用户文件。
const fs=require('node:fs/promises');const zlib=require('node:zlib');
function crc32(buffer){let crc=0xffffffff;for(const byte of buffer){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
async function readXpi(file){
 const data=await fs.readFile(file);if(data.length>64*1024*1024)throw Error('插件文件过大');
 let end=-1;for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--)if(data.readUInt32LE(i)===0x06054b50){end=i;break;}
 if(end<0)throw Error('插件 ZIP 目录无效');
 let offset=data.readUInt32LE(end+16);const count=data.readUInt16LE(end+10);
 for(let i=0;i<count;i++){
  if(data.readUInt32LE(offset)!==0x02014b50)throw Error('插件目录损坏');
  const method=data.readUInt16LE(offset+10),crc=data.readUInt32LE(offset+16),compressed=data.readUInt32LE(offset+20),size=data.readUInt32LE(offset+24),len=data.readUInt16LE(offset+28),extra=data.readUInt16LE(offset+30),comment=data.readUInt16LE(offset+32),local=data.readUInt32LE(offset+42);
  const name=data.subarray(offset+46,offset+46+len).toString('utf8');offset+=46+len+extra+comment;
  if(name!=='manifest.json')continue;
  if(size>1024*1024||data.readUInt32LE(local)!==0x04034b50)throw Error('插件清单无效');
  const start=local+30+data.readUInt16LE(local+26)+data.readUInt16LE(local+28),input=data.subarray(start,start+compressed);
  const manifest=method===0?input:method===8?zlib.inflateRawSync(input,{maxOutputLength:1024*1024}):null;
  if(!manifest||manifest.length!==size||crc32(manifest)!==crc)throw Error('插件清单校验失败');
  const result=JSON.parse(manifest.toString('utf8'));if(typeof result.version!=='string'||!/^\d[\w.+-]{0,63}$/.test(result.version))throw Error('插件版本格式无效');return {id:result.applications?.zotero?.id||result.browser_specific_settings?.gecko?.id||result.applications?.gecko?.id,version:result.version};
 }
 throw Error('插件缺少 manifest.json');
}
function textZip(files){
 const entries=[],directory=[];let offset=0;
 for(const [name,text]of Object.entries(files)){
  if(!/^[a-z0-9-]+\.(json|txt)$/i.test(name))throw Error('诊断包文件名无效');
  const filename=Buffer.from(name),body=Buffer.from(text),crc=crc32(body),local=Buffer.alloc(30),central=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt32LE(crc,14);local.writeUInt32LE(body.length,18);local.writeUInt32LE(body.length,22);local.writeUInt16LE(filename.length,26);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(0x800,8);central.writeUInt32LE(crc,16);central.writeUInt32LE(body.length,20);central.writeUInt32LE(body.length,24);central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);
  entries.push(local,filename,body);directory.push(central,filename);offset+=local.length+filename.length+body.length;
 }
 const end=Buffer.alloc(22),central=Buffer.concat(directory);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...entries,central,end]);
}
module.exports={readXpi,textZip,crc32};
