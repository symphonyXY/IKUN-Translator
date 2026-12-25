const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
function fixture(){
 const cursor={x:120,y:120};let bounds={x:100,y:100,width:292,height:56},moves=0,saves=0;
 const context={require:name=>name==='electron'?{screen:{getCursorScreenPoint:()=>({...cursor}),getAllDisplays:()=>[{workArea:{x:0,y:0,width:1920,height:1080}}],getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:1920,height:1080}})}}:require(name),module:{exports:{}}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../electron/pill.cjs'),'utf8'),context);
 const pill=Object.create(context.module.exports.Pill.prototype);
 pill.window={isDestroyed:()=>false,getBounds:()=>({...bounds}),getPosition:()=>[bounds.x,bounds.y],setPosition(){throw Error('Unsafe size-preserving native move');},setBounds(value){moves++;bounds={...value,width:value.width+1,height:value.height+1};}};
 pill.settings={update(){saves++;}};pill.onError=error=>{throw error;};
 return {pill,cursor,state:()=>({bounds,moves,saves})};
}
test('100 ordinary clicks and pointer jitter never move, resize or persist the capsule',()=>{
 const f=fixture();for(let i=0;i<100;i++){f.cursor.x=120;f.pill.drag({phase:'start',point:{x:120,y:120}});f.cursor.x=122;f.pill.drag({phase:'move'});f.pill.drag({phase:'end'});}
 assert.equal(f.state().moves,0);assert.equal(f.state().saves,0);assert.equal(f.state().bounds.width,292);
});
test('repeated drags pin native size instead of accumulating fractional-DPI offsets',()=>{
 const f=fixture();for(let i=0;i<100;i++){
  const {bounds}=f.state();const start={x:bounds.x+20,y:bounds.y+20};Object.assign(f.cursor,start);f.pill.drag({phase:'start',point:start});f.cursor.x+=i%2?10:-10;f.pill.drag({phase:'move'});f.pill.drag({phase:'end'});
 }
 assert.equal(f.state().moves,100);assert.equal(f.state().bounds.width,293);assert.equal(f.state().bounds.height,57);
});
