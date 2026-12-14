# 开发与验收

## 环境与版本

使用 Windows x64、Node.js 22.12+ 或 24 LTS、npm 与 Git。Node 版本还需满足锁定版本 Electron / Vite 的要求。首次准备需要网络。

```powershell
npm ci
npm run prepare:backend
npm run dev
```

准备脚本下载独立 Python，不调用全局 Python。当前固定基线见 `scripts/backend-sources.json`（`pdf2zh_next==2.10.2`、`BabelDOC==0.8.2` 与 `PyMuPDF==1.28.2`）。完整版本见 `resources/requirements-lock.txt`，来源与哈希见 `resources/backend-manifest.json`。可用 `npm run check:upstream` 只读检查上游差异，按需使用 `--upstream-commit` / `--refresh-plugin` / `--refresh-python` 分轨道刷新。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | Vite 与 Electron 开发模式 |
| `npm run build` | 生成图标、安装插图、离线字体，检查 TypeScript，构建界面 |
| `npm run format` / `npm run format:check` | 统一或检查自有前端、桌面控制器与发布模块的代码格式 |
| `npm run package:check` | 实际准备白名单副本与源码 ZIP，不生成或覆盖现有 EXE / ZIP |
| `npm start` | 运行已构建界面 |
| `npm test` | 回归测试；部分测试需要内置 Python 和 Windows |
| `npm run check:upstream` | 只读比对上游仓库变更类型与适配层契约预警 |
| `npm run verify:backend` | 真引擎、合成 PDF、仅环回网络的模拟翻译服务验证 |
| `node scripts/verify-backend.mjs --packaged` | 对发布副本执行真引擎合成 PDF 翻译，检查依赖筛选后的实际可用性 |
| `node scripts/verify-installer-isolated.mjs` | 用独立标识的同负载安装包验证安装、重装、快捷方式与卸载 |
| `npm run verify:companion` | 托盘、通知、胶囊、缓存与退出验收 |
| `npm run verify:environment` | Zotero 检测、七项体检与诊断导出验收 |
| `npm run verify:desktop` | Electron 桌面集成验证 |
| `npm run prepare:integrity` | 更新开发运行库完整性清单 |
| `npm run package:release` | 生成 NSIS 安装版、绿色 ZIP、校验与发布清单 |
| `npm run release:publish` | 上传并校验 GitHub Release，成功后清理本地已归档的旧包 |
| `npm run verify:release` | 验收最终 ZIP、离线启动、界面、资源与退出 |

`package:portable` 兼容转到双包构建。源码桌面验收使用独立数据目录，报告与截图集中保存到 `artifacts/<版本>/source/`。

## 发布设计

发布脚本在自有 staging 中复制白名单文件，不打包整个开发目录。原始 Python 环境保持完整；仅发布副本排除编译缓存、Scripts 启动器、已列明依赖中的 `tests/` 和 Gradio `.map` 文件。公开的 `numpy.testing` 等辅助模块及 DLL、模型、字体、包元数据、许可全部保留。发布运行库的 SHA-256 清单在筛选后重新生成。

NSIS 使用离线 ZIP 负载直接写入目标目录，避免旧 7z 路径的临时展开与整目录复制。低压缩档优先速度，代价是安装包可能更大。关闭 `differentialPackage` 确保 `useZip` 生效。配置依据见 [electron-builder NSIS 文档](https://www.electron.build/v26/docs/nsis/)。

安装插图由 `scripts/prepare-installer.mjs` 从品牌源图生成。窗口、Windows Shell、任务栏重新启动属性和快捷方式统一使用真实路径 `resources/icons/app.ico`，避免 Shell 无法读取 asar 内部资源。开发版使用独立的 `IKUN.Translator.Development` 标识，避免 Electron 的任务栏记录混入正式版。接口见 [Electron BaseWindow](https://www.electronjs.org/docs/latest/api/base-window)。

旧开发版可能留下与正式版同标识的开始菜单 `Electron.lnk`。启动时仅对目标为 `node_modules/electron/dist/electron.exe` 且标识确为 `IKUN.Translator` 的旧入口，将标识改为开发版；QA 不执行此迁移。任务栏关联依据见 [Microsoft AppUserModelID](https://learn.microsoft.com/en-us/windows/win32/shell/appids)。`node scripts/verify-taskbar.mjs --all-scales` 在真实 EXE 启动、显示及托盘恢复后，逐像素核对 HWND 图标与快捷方式 ICO，而非仅检查图标句柄非空。

两个包包含 README、`docs/` 中的说明及许可材料，以及 `CORRESPONDING-SOURCE.zip`。源码包包含应用、agent 导航、构建脚本、锁文件、上游插件/服务端和两套引擎 Python 源码。运行库、模型与大型产物不纳入 Git。

## 验收边界

`verify:release` 使用独立数据目录、随机端口，限制外网连接，验证真实 Electron / Python 启动与 100% / 150% 渲染缩放；不等同于全新 Windows 虚拟机、物理多屏或系统 DPI 测试。

`npm run verify:installer` 使用独立应用标识和安装目录验证安装、重装、快捷方式与卸载，并核对日常安装注册及用户偏好未被改变。不要为了验收卸载正式版本或修改真实自启项。

开发与打包输出位于 `artifacts/`、`release/` 与 `.backend-build/`，不提交用户日志与个人配置。

## 目录维护

页面编排在 `src/app/`，公共控件在 `src/components/`，物理弹簧与追光微交互在 `src/utils/`，业务页面、胶囊与托盘菜单在 `src/features/`。`src/style.css` 维护 6 层 Apple Liquid Glass 样式加载顺序，默认钛金石墨强调色，同时支持苹果蓝、靛青与清碧及 0–100% 透度调节。`npm run verify:appearance` 验证实窗浅色/深色/护眼配色、强调色切换、自定义右键菜单与托盘交互。

`electron/main.cjs` 负责应用生命周期，`electron/desktop/` 分别负责窗口、托盘、通知、自启偏好和受限 IPC。环境检测继续由 `electron/environment/` 维护。发布命令入口保留在 `scripts/`，具体阶段在 `scripts/release/`，源码验收共用 `scripts/lib/run-desktop-check.mjs`，不依赖旧版本目录。

品牌原图位于 `assets/brand/source-original.png`。版本从 **1.0.0** 开始；`release/` 长期仅保留当前版本成品和校验清单。`dist/`、`release/win-unpacked/` 为可清理的生成目录，分别通过 `npm run build`、`npm run package:release` 恢复；依赖展开包的验收命令需先重新打包。

说明文档统一在 `docs/`：架构为 `architecture.md`，贡献说明为 `contributing.md`，更新日志为 `changelog.md`，第三方材料索引为 `third-party-notices.md`。根目录 `AGENTS.md` 提供后续开发导航。旧验收目录及一次性测试数据可以清理；`node_modules/`、内置 Python、离线模型、字体及固定上游源码保留，避免后续开发重新下载。当前已安装程序与用户数据不在清理范围。

## 发布到 GitHub

维护者使用 [GitHub CLI](https://cli.github.com/) 并先执行 `gh auth login`。仓库身份使用 `symphonyXY` 和 `186928221+symphonyXY@users.noreply.github.com`。初次开源以当前完整源码建立单个初始提交，之前的开发提交与内部标签不发布。

1. 更新 `package.json` / `package-lock.json` 版本，补充 `docs/changelog.md` 和 `docs/releases/<版本>.md`。
2. 执行 `npm test`、`npm run package:release`、`npm run verify:release`，必要时运行安装器与后端验收。
3. 提交源码并推送 `main`；工作目录需干净，远端 `main` 必须与本地 HEAD 相同。
4. 执行 `npm run release:publish`。脚本创建 `v<版本>` 标签与草稿，上传两种分发包和 `SHA256SUMS.txt`，核对 GitHub 返回的大小和 SHA-256 后发布为最新正式版。已发布的版本不可覆盖；失败的草稿可用相同命令重试。

Release 附件仅包含 `IKUN-Translator-Setup-<版本>-x64.exe`、`IKUN-Translator-Portable-<版本>-x64.zip` 和 `SHA256SUMS.txt`。GitHub 自动提供仓库源码 ZIP / tar.gz；两种分发包还内含包括相关上游的 `CORRESPONDING-SOURCE.zip` 与许可材料。`win-unpacked/`、调试报告、内部 `release-manifest.json` 和构建缓存不上传为附件。

脚本确认当前版本已发布后，只清理 `release/` 顶层中版本号更低的本项目 EXE / ZIP；每个旧包都必须在对应的公开正式 Release 中有名称、大小和 SHA-256 完全一致的附件。归档缺失或校验不符时保留旧包并报错；从不删除 GitHub 历史 Release、标签、源码或用户数据。构建和上传失败不会触发本地清理。
