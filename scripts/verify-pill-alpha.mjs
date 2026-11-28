import sharp from 'sharp';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const version=JSON.parse(await fs.readFile(new URL('../package.json',import.meta.url),'utf8')).version;
const results=[];
for(const theme of ['light','dark']){
 const file=new URL(`../artifacts/${version}/source/companion/companion-pill-${theme}.png`,import.meta.url);
 const {data,info}=await sharp(fileURLToPath(file)).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const alpha=(x,y)=>data[(y*info.width+x)*4+3];let opaqueBoundary=0,softEdge=0;
 for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
  const a=alpha(x,y);
  if((x===0||y===0||x===info.width-1||y===info.height-1)&&a!==0)opaqueBoundary++;
  if(x>0&&y>0&&x<info.width-1&&y<info.height-1&&a>0&&a<220&&[alpha(x-1,y),alpha(x+1,y),alpha(x,y-1),alpha(x,y+1)].includes(0))softEdge++;
 }
 assert.equal(opaqueBoundary,0,`${theme}: rectangular backing visible at window edge`);
 assert.ok(softEdge>20,`${theme}: missing antialiased arc`);
 results.push({theme,width:info.width,height:info.height,opaqueBoundary,softEdge,passed:true});
}
await fs.writeFile(new URL(`../artifacts/${version}/source/companion/pill-alpha-verification.json`,import.meta.url),JSON.stringify({passed:true,results},null,2));
console.log('PASS transparent window boundary and antialiased arcs',results);
