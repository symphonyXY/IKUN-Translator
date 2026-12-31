# 开发与验收

## 环境与版本

使用 Windows 11 x64、Node.js（22.12+ / 24 LTS / 26）、npm 与 Git。首次准备后端需要网络。

```powershell
npm ci
npm run prepare:backend
npm run dev
```

准备脚本下载独立 Python 3.12 至工作区本地，不调用全局 Python。当前固定基线见 `scripts/backend-sources.json`（`pdf2zh_next==2.10.2`、`BabelDOC==0.8.2`、`PyMuPDF==1.28.2`、`httpx>=0.27,<1` 与上游 `zotero-pdf2zh v4.4.4`）。完整版本见 `resources/requirements-lock.txt`，来源与哈希见 `resources/backend-manifest.json`。可用 `npm run check:upstream` 只读检查上游差异。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | Vite 与 Electron 开发模式 |
| `npm run build` | 生成图标、安装插图、校验离线兜底字体，检查 TypeScript 并分包构建前端 |
| `npm run format` / `npm run format:check` | 统一或检查自有前端、桌面控制器与发布模块的代码格式 |
| `npm run package:check` | 实际准备白名单副本与纯净源码 ZIP，不生成或覆盖现有安装包 |
| `npm start` | 运行已构建界面 |
| `npm test` | 回归测试；部分测试需要内置 Python 和 Windows |
| `npm run check:upstream` | 只读比对上游仓库变更类型与适配层契约预警 |
| `npm run verify:backend` | 真引擎、合成 PDF、仅环回网络的模拟翻译服务验证 |
| `node scripts/verify-backend.mjs --packaged` | 对发布副本执行真引擎合成 PDF 翻译，检查混合归档与核心字体筛选后的可用性 |
| `npm run verify:installer` | 用独立标识的同负载流式安装包验证安装、重装耗时、快捷方式与卸载 |
| `npm run verify:companion` | 托盘、通知、胶囊、缓存与退出验收 |
| `npm run verify:environment` | 原生 Zotero 检测、七项体检与诊断导出验收 |
| `npm run verify:desktop` | Electron 桌面集成验证 |
| `npm run verify:appearance` | 实窗浅色 / 深色 / 护眼配色、强调色切换、右键菜单与托盘交互验收 |
| `npm run package:release` | 构建 64 位流式离线安装版 EXE、校验清单与发布清单 |
| `npm run verify:release` | 验收打包载荷在中文空格路径与断网审计下的离线启动、界面、资源与退出 |
| `npm run release:publish` | 上传并校验 GitHub Release（仅在用户确认发布时执行） |

源码桌面验收使用独立数据目录，报告与截图集中保存到 `artifacts/<版本>/source/`。

## 打包与极速安装设计

1. **运行库与核心离线资源筛选**：
   - 开发目录中的 `resources/python-runtime/` 与 `resources/offline-assets/` 始终保持完整不动；仅发布 staging 副本进行筛选和预编译归档。
   - `scripts/release/stage-resources.mjs` 将离线字体筛选为 15 项简中+英文核心字体并重算 `offline-assets/manifest.json`；`scripts/release/optimize-runtime.py` 将标准库、纯 Python 包和混合包 `.py` 统一预编译为 `ZIP_STORED` `.pyc` 归档，硬盘上保留 `.pyd`/`.dll`/数据文件与真路径 origin。
   - `scripts/release/artifacts.mjs` 在 `afterPack` 阶段裁剪 Electron 53 个无用外语 `.pak`（仅保留 `zh-CN.pak` 与 `en-US.pak`）并移除 `default_app.asar`。

2. **64 位零中转多线程流式安装包**：
   - `scripts/release/nsis-fast.mjs` 使用 Windows 自带 64 位 `.NET Framework 4.8` 编译器把 `scripts/release/stream-extractor.cs` 编译为约 `12 KB` 的零外部依赖流式解压助手，并将发布载荷均衡切分为 6 路 Zstd 分片并行压缩。
   - NSIS 仅包裹该 12 KB 助手生成约 `300 KB` 的中文向导本体（`CRCCheck off`、`SetCompress off`），构建完成后将 6 路分片流、目录/分片索引与 `IKUNZST1` 24 字节尾标追加至 EXE 尾部。
   - 安装时直接从安装包自身尾部多核流式喂入 Windows 11 原生 64 位 `tar.exe --zstd -xf -`，零中转文件写盘、同步内存校验 SHA-256 并实时驱动 NSIS 百分比与 MB/s 进度显示；完成页提供交互式「立即启动 IKUN Translator」勾选项。

3. **纯净对应源码包**：
   - `scripts/release/source-package.mjs` 自动排除编译二进制（`.pyd/.dll/.exe`）、大体积 `.gif` 演示动图与重复字体，在保证 100% AGPL-3.0 可重建合规的同时大幅缩减体积。

## 验收与数据安全边界

- `verify:release` 与 `verify:installer` 均使用独立临时目录、独立标识与随机端口，绝不卸载正式安装、不修改真实自启项、不触碰 `%LOCALAPPDATA%/IKUN Translator/` 或 `%APPDATA%/IKUN Translator/`。
- `node scripts/verify-taskbar.mjs --all-scales` 逐像素核对真实 EXE 的 HWND 大小图标与物理 `resources/icons/app.ico` 一致。
