import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {Sidecar}=require('../electron/sidecar.cjs');
const root=path.resolve(import.meta.dirname,'..');
const version=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).version;
const output=path.join(root,'artifacts',version,'backend');fs.mkdirSync(output,{recursive:true});
const fixture=path.join(process.env.LOCALAPPDATA,'IKUN Translator','verification','google-transport',String(Date.now()));
const resources=path.join(fixture,'resources');
fs.mkdirSync(path.join(resources,'backend'),{recursive:true});
for(const name of ['python-runtime','offline-assets','backend/upstream'])fs.symlinkSync(path.join(root,'resources',name),path.join(resources,name),'junction');
fs.copyFileSync(path.join(root,'resources/backend-manifest.json'),path.join(resources,'backend-manifest.json'));
for(const name of fs.readdirSync(path.join(root,'resources/backend')).filter(n=>n.endsWith('.py')))fs.copyFileSync(path.join(root,'resources/backend',name),path.join(resources,'backend',name));
fs.appendFileSync(path.join(resources,'backend/sitecustomize.py'),`
if os.environ.get('IKUN_GOOGLE_TRANSPORT') == '1':
    import requests, time, json
    from pathlib import Path
    def local_google_response(self, url, **kwargs):
        assert url == 'https://translate.google.com/_/TranslateWebserverUi/data/batchexecute', 'Unexpected network destination'
        counter = Path(os.environ['IKUN_DATA_DIR']) / 'transport-observations.json'
        values = json.loads(counter.read_text('utf-8')) if counter.exists() else []
        values.append(time.time())
        counter.write_text(json.dumps(values), 'utf-8')
        response = requests.Response()
        response.status_code = 429 if len(values) == 1 else 200
        response.url = url
        response.encoding = 'utf-8'
        response.headers['Retry-After'] = '2'
        payload = [None, [[[None, None, None, None, None, [['这是用于验证限流恢复的中文译文。内置模型识别段落并输出翻译文件。']]]]]]
        rpc = json.dumps([['wrb.fr', 'MkEWBc', json.dumps(payload, ensure_ascii=False)]], ensure_ascii=False)
        empty_rpc = json.dumps([['wrb.fr', 'MkEWBc', None, None, [3]]])
        response._content = ('Too Many Requests' if len(values) == 1 else empty_rpc if len(values) == 2 else rpc).encode('utf-8')
        response._content_consumed = True
        return response
    requests.Session.post = local_google_response
`);
const report={externalNetworkBlocked:true,transport:'test-local 429 then empty HTTP 200 RPC then valid RPC; real GoogleTranslator and pdf2zh_next',cases:[]};
process.env.IKUN_BLOCK_EXTERNAL='1';
for(const qps of [1,50]){
 const dataDir=path.join(fixture,'qps-'+qps);
 const service=new Sidecar({resources,dataDir});
 try{
  await service.setPort(18897);assert.equal((await service.start()).status,'running');
  const base='http://127.0.0.1:18897';
  const fileContent=fs.readFileSync(path.join(process.env.LOCALAPPDATA,'IKUN Translator','verification','fixture.pdf')).toString('base64');
  const accepted=await (await fetch(base+'/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({asyncJob:true,engine:'pdf2zh_next',next_service:'google',qps,poolSize:8,fileName:'google-recovery.pdf',fileContent,disableGlossary:true,ignoreCache:true,noWatermark:true})})).json();
  assert.equal(accepted.status,'accepted');
  let task;
  for(let i=0;i<120;i++){
   task=(await service.activity()).tasks.find(t=>t.taskId===accepted.taskId);
   if(task?.finished)break;
   await new Promise(r=>setTimeout(r,1000));
  }
  assert.equal(task?.status,'完成',JSON.stringify(task));
  const stamps=JSON.parse(fs.readFileSync(path.join(dataDir,'transport-observations.json'),'utf8'));
  assert.ok(stamps.length>=3);
  const gaps=stamps.slice(1).map((t,i)=>t-stamps[i]);
  assert.ok(gaps[0]>=2,'Retry-After ignored');
  assert.ok(gaps[1]>=5,'Empty RPC response was not retried with backoff');
  assert.ok(gaps.every(t=>t>=0),'Observed requests are ordered');
  const files=fs.readdirSync(path.join(dataDir,'translated')).filter(f=>/\.(?:mono|LR_dual)\.pdf$/.test(f));
  assert.equal(files.length,2);
  report.cases.push({qps,passed:true,requests:stamps.length,minimumRequestGap:Math.min(...gaps),retryWait:gaps[0],files});
  console.log('PASS Google transient 429 and empty RPC recovery, requested QPS',qps,'actual minimum gap',Math.min(...gaps).toFixed(2));
 }finally{await service.stop();fs.writeFileSync(path.join(output,'google-transport-verification.json'),JSON.stringify(report,null,2))}
}
