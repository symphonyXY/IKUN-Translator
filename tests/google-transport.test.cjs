const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
test('Google transport: Retry-After, RPC parsing, plugin settings, cooldown and bounded errors',()=>{
 const root=path.resolve(__dirname,'..');
 const r=spawnSync(path.join(root,'resources/python-runtime/python.exe'),['-I','-B','-X','utf8',path.join(__dirname,'test_google_transport.py')],{windowsHide:true,encoding:'utf8',timeout:60000});
 assert.equal(r.status,0,r.stdout+r.stderr);
});
