const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
test('activity excludes credentials and records interrupted tasks across restart',()=>{
 const root=path.resolve(__dirname,'..');
 const result=spawnSync(path.join(root,'resources/python-runtime/python.exe'),['-I','-B',path.join(__dirname,'test_desktop_activity.py')],{windowsHide:true,encoding:'utf8'});
 assert.equal(result.status,0,result.stdout+result.stderr);
});
