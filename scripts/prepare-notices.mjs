import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
const destination=path.resolve(import.meta.dirname,'../resources/licenses');
await fs.mkdir(destination,{recursive:true});
const sources={
 'BabelDOC-Assets-README.md':'https://raw.githubusercontent.com/funstory-ai/BabelDOC-Assets/main/README.md',
 'LXGWWenKaiGB-OFL.txt':'https://raw.githubusercontent.com/funstory-ai/BabelDOC-Assets/main/fonts/LXGWWenKaiGBOFL.txt',
 'LXGWWenKaiTC-OFL.txt':'https://raw.githubusercontent.com/funstory-ai/BabelDOC-Assets/main/fonts/LxgwWenkaiTCOFL.txt',
 'SourceHan-LICENSE.txt':'https://raw.githubusercontent.com/funstory-ai/BabelDOC-Assets/main/fonts/SourceHanTrueTypeLICENSE.txt',
 'GoNoto-LICENSE.txt':'https://raw.githubusercontent.com/satbyy/go-noto-universal/master/UNLICENSE.txt',
 'Klee-OFL.txt':'https://raw.githubusercontent.com/fontworks-fonts/Klee/master/OFL.txt',
 'Noto-LICENSE.txt':'https://raw.githubusercontent.com/notofonts/noto-fonts/main/LICENSE',
 'MaruBuri-README.md':'https://raw.githubusercontent.com/fonts-archive/MaruBuri/main/README.md',
 'DocLayout-YOLO-LICENSE.txt':'https://raw.githubusercontent.com/opendatalab/DocLayout-YOLO/main/LICENSE',
 'DocLayout-ONNX-model-card.md':'https://huggingface.co/wybxc/DocLayout-YOLO-DocStructBench-onnx/raw/main/README.md',
 'Apache-2.0.txt':'https://www.apache.org/licenses/LICENSE-2.0.txt',
 'Adobe-CMap-LICENSE.txt':'https://raw.githubusercontent.com/adobe-type-tools/cmap-resources/master/LICENSE.md',
 'tiktoken-LICENSE.txt':'https://raw.githubusercontent.com/openai/tiktoken/main/LICENSE',
};
const manifest=[];
for(const [file,url] of Object.entries(sources)) {
 let bytes;
 try {bytes=await fs.readFile(path.join(destination,file))}catch{
   const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
   if(!response.ok)throw Error(`${response.status} ${url}`);
   bytes=Buffer.from(await response.arrayBuffer());
   await fs.writeFile(path.join(destination,file),bytes);
 }
 manifest.push({file,url,sha256:createHash('sha256').update(bytes).digest('hex')});
}
await fs.writeFile(path.join(destination,'sources.json'),JSON.stringify(manifest,null,2));
console.log(`Prepared ${manifest.length} upstream license/source notices.`);
