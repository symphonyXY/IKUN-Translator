import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {Sidecar}=require('../electron/sidecar.cjs');
const root=path.resolve(import.meta.dirname,'..');
const version=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).version;
const output=path.join(root,'artifacts',version,'backend');fs.mkdirSync(output,{recursive:true});
const fixture=path.join(process.env.LOCALAPPDATA,'IKUN Translator','verification','provider-error-fixture',String(Date.now()));
const dataDir=path.join(fixture,'data');
const resources=path.join(fixture,'resources');
fs.mkdirSync(path.join(resources,'backend'),{recursive:true});
for(const name of ['python-runtime','offline-assets','backend/upstream']) {
 const target=path.join(resources,name);
 if(!fs.existsSync(target))fs.symlinkSync(path.join(root,'resources',name),target,'junction');
}
fs.copyFileSync(path.join(root,'resources/backend-manifest.json'),path.join(resources,'backend-manifest.json'));
for(const name of fs.readdirSync(path.join(root,'resources/backend')).filter(n=>n.endsWith('.py')))fs.copyFileSync(path.join(root,'resources/backend',name),path.join(resources,'backend',name));
// Test-local challenge response: verify the real Google transport fails clearly
// without sending text or network requests to Google.
fs.appendFileSync(path.join(resources,'backend/sitecustomize.py'),`\nif os.environ.get('IKUN_DATA_DIR'):\n    import requests\n    def limited(self, url, **kwargs):\n        print('MOCK_GOOGLE_CHALLENGE', flush=True)\n        response = requests.Response()\n        response.status_code = 429\n        response.url = 'https://www.google.com/sorry/index'\n        response._content = b'Too Many Requests'\n        response._content_consumed = True\n        return response\n    requests.Session.post = limited\n`);
const service=new Sidecar({resources,dataDir});
process.env.IKUN_BLOCK_EXTERNAL='1';
try{
 await service.setPort(18894);
 assert.equal((await service.start()).status,'running');
 const base='http://127.0.0.1:18894';
 const response=await fetch(base+'/compare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({asyncJob:true,engine:'pdf2zh_next',next_service:'google',fileName:'rate-limit-probe.pdf',fileContent:fs.readFileSync(path.join(process.env.LOCALAPPDATA,'IKUN Translator','verification','fixture.pdf')).toString('base64'),disableGlossary:true,ignoreCache:true,qps:1,poolSize:1})});
 const accepted=await response.json();assert.equal(accepted.status,'accepted');
 let task;
 for(let i=0;i<180;i++){
  const state=await (await fetch(base+'/api/tasks')).json();
  task=state.tasks.find(item=>item.taskId===accepted.taskId);
  if(task?.finished)break;
  await new Promise(r=>setTimeout(r,1000));
 }
 assert.ok(task?.finished,'Task did not finish within 180s');
 assert.equal(task.status,'失败');assert.match(task.message,/HTTP 429/);assert.match(task.message,/暂停/);
 assert.match(task.message,/Google/);
 const log=fs.readFileSync(path.join(dataDir,'logs/backend.log'),'utf8');assert.ok(log.includes('MOCK_GOOGLE_CHALLENGE'));assert.ok(!log.includes('Error in sitecustomize'));
 fs.writeFileSync(path.join(output,'provider-error-verification.json'),JSON.stringify({passed:true,transport:'test-local requests.Response(429), real GoogleTranslator',message:task.message,status:task.status,externalNetworkBlocked:true},null,2));
 console.log('PASS real engine HTTP 429 → accepted /compare task → actionable Zotero error');
}finally{await service.stop();}
