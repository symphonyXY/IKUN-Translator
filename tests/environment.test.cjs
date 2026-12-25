// 使用隔离配置验证安装、脱敏、完整性与端口冲突，绝不改动真实 Zotero 或启动项。
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');const net=require('node:net');const crypto=require('node:crypto');
const {profilesAt,compareVersions,pluginState,PLUGIN_ID}=require('../electron/environment/profiles.cjs');const {ZoteroManager}=require('../electron/environment/zotero.cjs');const {readXpi,textZip}=require('../electron/environment/archive.cjs');const {redact,recentLogs}=require('../electron/environment/privacy.cjs');const {verifyManifest}=require('../electron/environment/integrity.cjs');const {portInfo}=require('../electron/environment/windows.cjs');
const resources=path.resolve(__dirname,'../resources');
const bundledPluginVersion=JSON.parse(require('node:fs').readFileSync(path.join(resources,'backend-manifest.json'),'utf8')).plugin.version.replace(/^v/,'');
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'ikun-environment-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return root;}
async function profile(root,name='default'){const directory=path.join(root,'Profiles',name);await fs.mkdir(path.join(directory,'extensions'),{recursive:true});return directory;}
test('profiles.ini supports default, absolute, scanned and extension registration states',async t=>{
 const root=await fixture(t),a=await profile(root,'a'),b=await profile(root,'b'),c=await profile(root,'c');
 await fs.writeFile(path.join(root,'profiles.ini'),`[Profile0]\nName=B\nIsRelative=0\nPath=${b}\n[Profile1]\nName=A\nIsRelative=1\nPath=Profiles/a\nDefault=1\n`);
 await fs.copyFile(path.join(resources,'zotero-plugin','zotero-pdf-2-zh.xpi'),path.join(a,'extensions',PLUGIN_ID+'.xpi'));
 await fs.writeFile(path.join(a,'extensions.json'),JSON.stringify({addons:[{id:PLUGIN_ID,version:bundledPluginVersion,active:true}]}));
 const result=await profilesAt(root);assert.equal(result.profiles.length,3);assert.equal(result.profiles[0].path,a);assert.equal(result.profiles[0].fileVersion,bundledPluginVersion);assert.equal(pluginState(result.profiles[0],{version:bundledPluginVersion}),'current');
 assert.equal(pluginState({...result.profiles[0],registeredVersion:'4.1.7'},{version:bundledPluginVersion}),'pending');assert.equal(pluginState({...result.profiles[0],disabled:true},{version:bundledPluginVersion}),'disabled');
 assert.ok(result.profiles.some(x=>x.path===b));assert.ok(result.profiles.some(x=>x.path===c));assert.equal(compareVersions('v4.1.10','4.1.8'),1);assert.equal(compareVersions('4.1.8','v4.1.8'),0);
 assert.equal(compareVersions('4.1.8-beta.2','4.1.8'),-1);assert.equal(compareVersions('4.1.8+build1','4.1.8'),0);
 await fs.appendFile(path.join(root,'profiles.ini'),'[InstallABC]\nDefault=Profiles/b\n');assert.equal((await profilesAt(root)).profiles[0].path,b);
});
test('offline installation is atomic, preserves old XPI and never edits extensions.json',async t=>{
 const root=await fixture(t),directory=await profile(root),target=path.join(directory,'extensions',PLUGIN_ID+'.xpi'),registry=path.join(directory,'extensions.json');
 await fs.writeFile(target,'previous plugin');await fs.writeFile(registry,'{"addons":[]}');
 const adapter={probeZotero:async()=>({running:[],installs:[]})},manager=new ZoteroManager({resources,dataDir:path.join(root,'data'),profileRoot:root,platform:adapter});
 const result=await manager.install({profileId:directory,mode:'offline'});assert.equal(result.installed,true);assert.equal((await readXpi(target)).version,bundledPluginVersion);assert.equal(await fs.readFile(registry,'utf8'),'{"addons":[]}');assert.equal((await manager.detect()).profiles[0].state,'pending');
 const backupDirs=await fs.readdir(path.join(root,'data','plugin-backups'));const backups=await fs.readdir(path.join(root,'data','plugin-backups',backupDirs[0]));assert.equal(await fs.readFile(path.join(root,'data','plugin-backups',backupDirs[0],backups[0]),'utf8'),'previous plugin');assert.deepEqual((await fs.readdir(path.dirname(target))).filter(x=>x.endsWith('.tmp')),[]);
});
test('running Zotero requires choice; cancelled normal exit never writes or force kills',async t=>{
 const root=await fixture(t),directory=await profile(root);let closes=0,starts=0;
 const adapter={probeZotero:async()=>({running:[{pid:123}],installs:[{path:'zotero.exe'}]}),closeZotero:async()=>{closes++;},launchZotero:async()=>{starts++;}};
 const manager=new ZoteroManager({resources,dataDir:root,profileRoot:root,platform:adapter,closeTimeout:5});
 assert.equal((await manager.install({profileId:directory,mode:'offline'})).requiresChoice,true);assert.equal(closes,0);
 await assert.rejects(manager.install({profileId:directory,mode:'close-restart'}),/尚未退出/);assert.equal(closes,1);assert.equal(starts,0);assert.equal((await manager.detect()).profiles[0].filePresent,false);
});
test('safe close installs only after all Zotero processes exit and restarts selected profile',async t=>{
 const root=await fixture(t),directory=await profile(root);let running=true,launched;
 const adapter={probeZotero:async()=>({running:running?[{pid:123}]:[],installs:[{path:'zotero.exe'}]}),closeZotero:async()=>{running=false;},launchZotero:async(...args)=>{launched=args;}};
 const manager=new ZoteroManager({resources,dataDir:root,profileRoot:root,platform:adapter});const result=await manager.install({profileId:directory,mode:'close-restart'});
 assert.equal(result.launched,true);assert.deepEqual(launched,['zotero.exe',directory]);
 await assert.rejects(manager.install({profileId:path.join(root,'arbitrary'),mode:'offline'}),/目标配置/);
});
test('corrupt bundled XPI is rejected before closing Zotero or modifying any file',async t=>{
 const root=await fixture(t),directory=await profile(root);let closed=false;const manager=new ZoteroManager({resources:root,dataDir:root,profileRoot:root,platform:{probeZotero:async()=>({running:[{pid:1}],installs:[]}),closeZotero:async()=>{closed=true;}}});
 await assert.rejects(manager.install({profileId:directory,mode:'close-restart'}),/内置/);assert.equal(closed,false);
});
test('integrity catches same-size corruption and traversal paths',async t=>{
 const root=await fixture(t);await fs.writeFile(path.join(root,'asset'),'safe');const manifest={files:[{path:'asset',size:4,sha256:crypto.createHash('sha256').update('safe').digest('hex')}]};
 assert.deepEqual((await verifyManifest(root,manifest)).failures,[]);await fs.writeFile(path.join(root,'asset'),'evil');assert.deepEqual((await verifyManifest(root,manifest)).failures,['asset']);manifest.files[0].path='../asset';assert.deepEqual((await verifyManifest(root,manifest)).failures,['../asset']);
});
test('logs redact spaced and multiline keys, configured unlabelled keys and truncated tails',async t=>{
 const root=await fixture(t);await fs.mkdir(path.join(root,'config'));await fs.mkdir(path.join(root,'logs'));
 await fs.writeFile(path.join(root,'config','provider.json'),JSON.stringify({provider:{apiKey:'unlabelled-provider-credential'}}));
 const sensitive=['apiKey="secret with spaces"','{"api_key":"line1\nline2"}','Authorization: Bearer hidden-value','https://user:pass@example.test/api?key=hidden-query','sk-secret-123'];
 for(const text of sensitive){const output=redact(text);for(const value of ['secret with spaces','line1','line2','hidden-value','user:pass','hidden-query','sk-secret-123'])assert.ok(!output.includes(value),output);}
 assert.ok(!redact(JSON.stringify({apiKey:'first"escaped-private-tail'})).includes('escaped-private-tail'));
 await fs.writeFile(path.join(root,'logs','backend.log'),'raw unlabelled-provider-credential\n'+sensitive.join('\n'));const output=await recentLogs(root);assert.ok(!output.includes('unlabelled-provider-credential'));assert.ok(!output.includes('secret with spaces'));
 await fs.writeFile(path.join(root,'logs','backend.log'),'apiKey='+('private-secret'.repeat(100)));assert.ok(!(await recentLogs(root,128)).includes('private-secret'));
});
test('ZIP builder only accepts diagnostic text names and XPI reader validates manifest CRC',async t=>{
 const zip=textZip({'system.json':'{}','recent-logs.txt':'safe'});assert.equal(zip.readUInt32LE(0),0x04034b50);assert.throws(()=>textZip({'paper.pdf':'PDF'}),/文件名/);
 const root=await fixture(t),file=path.join(root,'corrupt.xpi');await fs.writeFile(file,textZip({'manifest.json':'{"version":"4.1.8"}'}));assert.equal((await readXpi(file)).version,'4.1.8');const changed=await fs.readFile(file);changed[45]^=1;await fs.writeFile(file,changed);await assert.rejects(readXpi(file),/校验失败/);
});
test('real Windows port probe identifies external node PID without mistaking it for own engine',async()=>{
 const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{const port=server.address().port,result=await portInfo(port,null);assert.equal(result.external,true);assert.equal(result.free,false);assert.ok(result.owners.some(x=>x.pid===process.pid&&/node/i.test(x.name)));const owned=await portInfo(port,process.pid);assert.equal(owned.external,false);assert.equal(owned.owners[0].owned,true);}finally{await new Promise(resolve=>server.close(resolve));}
});
test('health rejects external services when no owned child exists, even with a matching marker',async t=>{
 const root=await fixture(t),{Sidecar}=require('../electron/sidecar.cjs'),service=new Sidecar({resources,dataDir:root});
 await assert.rejects(service.health(),/本应用引擎未运行/);
});
test('offline resource repair verifies a local source, restores corruption and protects live tasks',async t=>{
 const {repairResources}=require('../electron/environment/repair.cjs'),root=await fixture(t),source=path.join(root,'complete-package'),target=path.join(root,'damaged-resources'),content='offline runtime',fingerprint={upstreamCommit:'same',python:{sha256:'python'},plugin:{sha256:'plugin'}};
 await fs.mkdir(path.join(source,'resources','python-runtime'),{recursive:true});await fs.mkdir(path.join(target,'python-runtime'),{recursive:true});await fs.writeFile(path.join(source,'resources','backend-manifest.json'),JSON.stringify(fingerprint));await fs.writeFile(path.join(target,'backend-manifest.json'),JSON.stringify(fingerprint));
 const manifest={files:[{path:'python.exe',size:content.length,sha256:crypto.createHash('sha256').update(content).digest('hex')}]};await fs.writeFile(path.join(source,'resources','runtime-integrity.json'),JSON.stringify(manifest));await fs.writeFile(path.join(source,'resources','python-runtime','python.exe'),content);await fs.writeFile(path.join(target,'python-runtime','python.exe'),'corrupt runtime');
 let stops=0,starts=0;const sidecar={child:{pid:1},action:fn=>fn(),_stop:async()=>{stops++;},_start:async()=>{starts++;}},hub={state:{tasks:[{finished:false}]},refresh:async()=>({})};
 await assert.rejects(repairResources({kind:'python',source,resources:target,sidecar,hub}),/翻译结束/);assert.equal(stops,0);assert.equal(await fs.readFile(path.join(target,'python-runtime','python.exe'),'utf8'),'corrupt runtime');
 hub.state.tasks=[];const result=await repairResources({kind:'python',source,resources:target,sidecar,hub});assert.equal(result.repaired,1);assert.equal(stops,1);assert.equal(starts,1);assert.equal(await fs.readFile(path.join(target,'python-runtime','python.exe'),'utf8'),content);
 await fs.writeFile(path.join(source,'resources','python-runtime','python.exe'),'bad');await assert.rejects(repairResources({kind:'python',source,resources:target,sidecar,hub}),/来源|所选离线包/);assert.equal(stops,1);
});
test('diagnostic ZIP stays valid when error strings contain quoted credentials and excludes documents',async t=>{
 const {Diagnostics}=require('../electron/environment/diagnostics.cjs'),root=await fixture(t);await fs.mkdir(path.join(root,'config'));await fs.mkdir(path.join(root,'logs'));await fs.mkdir(path.join(root,'translated'));
 await fs.writeFile(path.join(root,'config','keys.json'),JSON.stringify({apiKey:'unlabelled-key-456'}));await fs.writeFile(path.join(root,'logs','backend.log'),'raw unlabelled-key-456\n{"fileContent":"DOCUMENT-BASE64-PRIVATE"}');await fs.writeFile(path.join(root,'translated','private.pdf'),'PRIVATE-PAPER');
 const diagnostics=new Diagnostics({dataDir:root});diagnostics.run=async()=>({service:{message:'provider api_key = "quoted-credential-123" failed'},zotero:null,checks:[]});const file=path.join(root,'diagnostic.zip');await diagnostics.exportTo(file,{version:'test'});
 const data=await fs.readFile(file),contents={};let offset=0;while(data.readUInt32LE(offset)===0x04034b50){const length=data.readUInt16LE(offset+26),extra=data.readUInt16LE(offset+28),size=data.readUInt32LE(offset+18),name=data.subarray(offset+30,offset+30+length).toString(),start=offset+30+length+extra;contents[name]=data.subarray(start,start+size).toString();offset=start+size;}
 assert.deepEqual(Object.keys(contents),['system.json','self-check.json','recent-logs.txt','readme.txt']);JSON.parse(contents['system.json']);JSON.parse(contents['self-check.json']);for(const text of Object.values(contents))for(const value of ['unlabelled-key-456','quoted-credential-123','DOCUMENT-BASE64-PRIVATE','PRIVATE-PAPER'])assert.ok(!text.includes(value),value);
});
