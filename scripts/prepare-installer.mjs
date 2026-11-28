// 从既有品牌图标生成原生安装向导插图；全程离线、无额外素材依赖。
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { root } from './release-utils.mjs';

const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const icon = await sharp(path.join(root, 'assets/brand/source-original.png')).trim({ threshold: 16 }).png().toBuffer();
const artwork = `data:image/png;base64,${icon.toString('base64')}`;
const sidebar = `<svg xmlns="http://www.w3.org/2000/svg" width="328" height="628" viewBox="0 0 164 314">
 <defs><linearGradient id="bg" x2="0.6" y2="1"><stop stop-color="#e3edf8"/><stop offset="1" stop-color="#cbdced"/></linearGradient>
 <radialGradient id="light"><stop stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
 <path fill="url(#bg)" d="M0 0h164v314H0z"/><ellipse cx="70" cy="104" rx="128" ry="158" fill="url(#light)"/>
 <circle cx="150" cy="268" r="91" fill="none" stroke="#fff" stroke-opacity=".38"/>
 <circle cx="150" cy="268" r="68" fill="none" stroke="#fff" stroke-opacity=".3"/>
 <rect x="30" y="52" width="104" height="104" rx="26" fill="#fff" fill-opacity=".5" stroke="#fff" stroke-opacity=".8"/>
 <image href="${artwork}" x="43" y="65" width="78" height="78"/>
 <g font-family="Segoe UI,Arial,sans-serif" fill="#263d57">
 <text x="82" y="188" text-anchor="middle" font-size="23" font-weight="600" letter-spacing="2">IKUN</text>
 <text x="82" y="207" text-anchor="middle" font-size="13">Translator</text>
 <path d="M62 226h40" stroke="#597c9e" stroke-opacity=".45"/>
 <text x="82" y="245" text-anchor="middle" font-size="7" letter-spacing="1.2" fill="#526d88">ZOTERO COMPANION</text>
 <text x="18" y="290" font-size="7" letter-spacing=".6" fill="#526d88">WINDOWS x64</text>
 <text x="146" y="290" text-anchor="end" font-size="7" fill="#526d88">${pkg.version}</text></g></svg>`;
const header = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="114" viewBox="0 0 150 57">
 <path fill="#f5f8fc" d="M0 0h150v57H0z"/><image href="${artwork}" x="104" y="10" width="36" height="36"/>
 <text x="94" y="27" text-anchor="end" font-family="Segoe UI,Arial,sans-serif" font-size="12" font-weight="600" fill="#263d57">IKUN</text>
 <text x="94" y="40" text-anchor="end" font-family="Segoe UI,Arial,sans-serif" font-size="8" fill="#526d88">Translator</text></svg>`;

// NSIS 读取 24-bit BMP；显式写出行对齐及倒序像素，避免引入转换工具。
async function bitmap(svg, name) {
 const { data, info } = await sharp(Buffer.from(svg)).flatten({ background: '#f5f8fc' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
 const stride = (info.width * 3 + 3) & ~3;
 const bmp = Buffer.alloc(54 + stride * info.height);
 bmp.write('BM'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
 bmp.writeInt32LE(info.width, 18); bmp.writeInt32LE(info.height, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
 bmp.writeUInt32LE(stride * info.height, 34);
 for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
  const src = (y * info.width + x) * 3, dest = 54 + (info.height - 1 - y) * stride + x * 3;
  bmp[dest] = data[src + 2]; bmp[dest + 1] = data[src + 1]; bmp[dest + 2] = data[src];
 }
 await fs.writeFile(path.join(root, 'build', name), bmp);
}
await bitmap(sidebar, 'installer-sidebar.bmp');
await bitmap(header, 'installer-header.bmp');
console.log('Prepared offline installer artwork.');
