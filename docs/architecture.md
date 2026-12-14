# IKUN Translator 架构与目录职责

版本以根目录 `package.json` 为准。项目使用 Electron + React + TypeScript + Python，界面、桌面集成与翻译引擎分层；后续 agent 先读根目录 `AGENTS.md`。

## 源码分区

| 目录 / 文件 | 职责 |
| --- | --- |
| src/main.tsx | 挂载 React，选择工作台或悬浮胶囊 |
| src/app/app.tsx | 标题栏、侧栏和页面选择 |
| src/app/use-workbench.ts | 桌面订阅、偏好、引擎与任务操作 |
| src/app/use-window-appearance.ts | 系统外观、文档主题与焦点状态 |
| src/components/ | 液态焦点卡、自定义下拉菜单、主题切换与液态玻璃右键菜单 |
| src/utils/ | 二阶可打断物理弹簧、全局镜面追光微磁吸与统一玻璃主题同步 |
| src/features/overview/ | 引擎、Zotero 连接与任务概览 |
| src/features/tasks/ | 任务列表、状态筛选、历史搜索与进度文案 |
| src/features/settings/ | 外观与液态玻璃、Windows 伴侣、版本与上游更新检测、存储与预览 |
| src/features/environment/ | Zotero 安装引导、实时分步自检与滑出日志抽屉 |
| src/features/progress-pill/ | 进度胶囊、指针拖动及独立样式 |
| src/styles/ | 6 层 Apple Liquid Glass 样式（tokens / base / surfaces / layout / controls / motion） |
| electron/main.cjs | 单实例、多屏安全窗口记忆、生命周期和模块编排 |
| electron/desktop/ | 窗口、窗口边界纠偏、托盘、通知、自启偏好和受限 IPC |
| electron/environment/ | Windows / Zotero 检测、分步错峰自检、上游变更检测、完整性、修复及诊断导出 |
| electron/sidecar.cjs | Python 启停、健康检查和进程回收 |
| electron/task-hub.cjs | 单一 SSE 订阅、任务对账、取消与历史 |
| resources/backend/ | 自有 Python 适配；upstream/ 保留第三方原始服务端 |

界面只通过 preload 暴露的白名单调用桌面能力，不直接操作 Node、Shell 或任意路径。主窗口和胶囊分别核验 IPC 发送窗口及 frame。

## 素材与样式

- assets/brand/source-original.png 是品牌原图；图标生成脚本从此派生应用、任务栏和托盘图标。
- assets/icons/ 是派生图标；public/assets/ 是 Vite 静态文件出口。
- build/ 是 electron-builder 使用的安装向导脚本、ICO 和生成插图。
- src/style.css 维护 6 层样式加载顺序：tokens.css → base.css → surfaces.css → layout.css → controls.css → motion.css。
- 支持浅色 / 深色 / 夜间护眼 / 跟随系统 4 档外观、4 款系统强调色（默认钛金石墨）与 0–100% 无级液态玻璃透度调节，主窗口、悬浮胶囊与托盘菜单共享同一套 Token。
- Python 模型、字体、CMap 和分词缓存位于 resources/offline-assets/，字体与模型许可位于 resources/licenses/。

## 构建分区

| 路径 | 职责 |
| --- | --- |
| scripts/prepare-*.mjs | 依赖、离线资源、字体、许可与图标准备入口 |
| scripts/package-release.mjs | 发布流程编排；--stage-only 仅检查准备阶段 |
| scripts/release/manifest.mjs | 运行资源、对应源码和复用脚本白名单 |
| scripts/release/stage-app.mjs | 桌面副本、生产 CSP 和开发验收入口剥离 |
| scripts/release/stage-resources.mjs | 发布资源筛选和 SHA-256 完整性清单 |
| scripts/release/source-package.mjs | 应用及 AGPL 上游对应源码 ZIP |
| scripts/release/artifacts.mjs | NSIS、绿色 ZIP 和校验清单 |
| scripts/lib/run-desktop-check.mjs | 独立数据目录中的源码桌面验收与报告收集 |
| tests/ | 自动回归；不运行真实自启或修改日常 Zotero 配置 |
| .backend-build/ | 依赖准备缓存、固定上游源码和自有 staging |
| dist/ | Vite 前端生成物 |
| artifacts/<版本>/ | 当前版本的本机验收报告；旧报告和测试数据可清理 |
| release/ | 已交付的当前安装版、绿色版和清单 |

npm run build 检查类型并生成 dist/；dist/ 清理后需先构建才能 npm start。npm test 执行回归。npm run package:check 实际准备发布副本和源码包，完成后清理本次 staging，不覆盖已交付产物。npm run package:release 才生成安装版与绿色版。release/win-unpacked/ 为打包时的重复展开目录，验收后可清理，需要检查展开包时重新打包。

## 运行数据与离线边界

安装版运行数据位于 %LOCALAPPDATA%/IKUN Translator/，桌面偏好位于 %APPDATA%/IKUN Translator/settings.json。便携标记 portable.flag 存在时，数据位于程序旁的 data/。整理项目目录不迁移这些个人数据。

本机 Python 3.12、引擎、版面识别模型和字体随完整包提供。在线翻译服务仍需要网络和用户配置；离线模型用于版面识别，不是内置翻译大语言模型。

Python 进程只写用户数据目录；启动、退出、取消和 Job Object 回收由桌面边界管理。端口冲突不会终止其他进程。自启写入失败仅读回真实状态，不重复注册或回滚写入。通知入口在真正需要通知时按需创建，已有快捷方式保持不覆盖。

## 文档与版本

- [使用指南](usage.md)、[开发指南](development.md)、[故障排查](troubleshooting.md)。
- [变更记录](changelog.md) 与 releases/ 中的各版本发布说明保留迭代历史。
- release/ 仅长期保留当前版本安装版、绿色版及校验清单；artifacts/ 按当前版本保存验收证据。
- .backend-build/ 保留对应源码和构建时临时 staging；一次性修改脚本、旧日志和重复下载缓存不作长期存档。
