# IKUN Translator 架构与目录职责

版本以根目录 `package.json` 为准（当前 `1.1.0`，基于 1.0.0 极速架构演进）。项目使用 Electron + React + TypeScript + Python，界面、桌面集成、原生系统探测与翻译引擎严格分层；后续 agent 先读根目录 `AGENTS.md`。

## 源码分区

| 目录 / 文件 | 职责 |
| --- | --- |
| src/main.tsx | 按窗口角色（主工作台 / 悬浮胶囊 / 托盘菜单）懒加载入口 |
| src/app/app.tsx | 标题栏、侧栏、首屏概览同步载入与子页面按需懒加载预热 |
| src/app/use-workbench.ts | 桌面订阅、偏好、引擎与任务操作 |
| src/app/use-window-appearance.ts | 系统外观、文档主题与焦点状态 |
| src/components/ | 液态焦点卡、自定义下拉菜单、主题切换与液态玻璃右键菜单 |
| src/utils/ | 二阶可打断物理弹簧、DOM 缓存版全局镜面追光微磁吸与统一玻璃主题同步 |
| src/features/overview/ | 引擎、Zotero 连接与任务概览 |
| src/features/tasks/ | 任务列表、状态筛选、历史搜索与进度文案 |
| src/features/paper/ | 内嵌 OmniPaper 论文工作台视图与工具栏 |
| src/features/settings/ | 外观与液态玻璃、常规设置、程序与上游更新检测、存储与预览 |
| src/features/environment/ | Zotero 安装引导、实时分步自检与滑出日志抽屉 |
| src/features/progress-pill/ | 进度胶囊、指针拖动及独立样式 |
| src/styles/ | 6 层 Apple Liquid Glass 样式（tokens / base / surfaces / layout / controls / motion） |
| electron/main.cjs | 单实例前置锁、只读离线字体协议、优先建窗与延后外设初始化 |
| electron/desktop/ | 窗口、窗口边界纠偏、内嵌论文工作台视图、启动毫秒打卡、托盘、通知、自启偏好与受限 IPC |
| electron/environment/ | 原生轻量 Windows / Zotero 检测、分步错峰自检、上游变更检测、应用内更新、完整性、修复及诊断导出 |
| electron/sidecar.cjs | Python 启停、握手唤醒健康检查和进程回收 |
| electron/task-hub.cjs | 单一 SSE 订阅、任务对账、取消与历史 |
| resources/backend/ | 自有 Python 适配（重库懒加载与核心离线字体预热）；upstream/ 保留第三方原始服务端零改动 |

界面只通过 preload 暴露的白名单调用桌面能力，不直接操作 Node、Shell 或任意路径。主窗口、悬浮胶囊与托盘菜单分别核验 IPC 发送窗口及 frame。

## 素材与样式

- assets/brand/source-original.png 是品牌原图；图标生成脚本从此派生应用、任务栏和托盘图标。
- assets/icons/ 是派生图标；public/assets/ 存放 Vite 静态图标（不再复制 10 MB 字体，离线兜底字体由主进程 `ikun-asset://` 协议直接复用 `resources/offline-assets/`）。
- build/ 是 NSIS 中文向导脚本、ICO 和生成插图。
- src/style.css 维护 6 层样式加载顺序：tokens.css → base.css → surfaces.css → layout.css → controls.css → motion.css。
- 支持浅色 / 深色 / 夜间护眼 / 跟随系统 4 档外观、4 款系统强调色（默认钛金石墨）与 0–100% 无级液态玻璃透度调节，主窗口、悬浮胶囊与托盘菜单共享同一套 Token。
- 开发目录 `resources/offline-assets/` 保留完整资源；发布副本筛选为简中+英文核心离线字体、版面模型、CMap 与 Tiktoken，许可位于 `resources/licenses/`。

## 构建分区

| 路径 | 职责 |
| --- | --- |
| scripts/prepare-*.mjs | 依赖、离线资源、字体校验、许可与图标准备入口 |
| scripts/package-release.mjs | 发布流程编排；--stage-only 仅检查准备阶段 |
| scripts/release/manifest.mjs | 运行资源、对应源码和复用脚本白名单 |
| scripts/release/stage-app.mjs | 桌面副本、生产 CSP 和开发验收入口剥离 |
| scripts/release/stage-resources.mjs | 简中+英文核心离线资源筛选、运行库混合归档与 SHA-256 清单 |
| scripts/release/optimize-runtime.py | 标准库、纯 Python 包与混合包脚本统一预编译为零压缩 `.pyc` 归档 |
| scripts/release/stream-extractor.cs | 64 位原生零中转多线程 Zstd 流式解压助手源码 |
| scripts/release/nsis-fast.mjs | 6 路均衡 Zstd 分片并行压缩与 PE 尾部载荷封装 |
| scripts/release/source-package.mjs | 纯净应用及 AGPL 上游对应源码 ZIP（自动排除编译二进制与动图） |
| scripts/release/artifacts.mjs | Electron 外语包裁剪、NSIS 流式安装包与校验清单 |
| scripts/lib/run-desktop-check.mjs | 独立数据目录中的源码桌面验收与报告收集 |
| tests/ | 自动回归；不运行真实自启或修改日常 Zotero 配置 |
| .backend-build/ | 依赖准备缓存、固定上游源码和自有 staging |
| dist/ | Vite 分包构建产物 |
| artifacts/<版本>/ | 当前版本的本机验收报告 |
| release/ | 已交付的当前安装版和清单 |

## 运行数据与离线边界

运行数据在存在可写 D 盘时默认位于 `D:\IKUN Translator Data`（无 D 盘时自动回退至 `%LOCALAPPDATA%/IKUN Translator/`），支持在设置页自定义并在运行时安全切换；桌面偏好位于 `%APPDATA%/IKUN Translator/settings.json`（原子写盘且坏配置自动备份自愈）。

本机 Python 3.12、引擎、版面识别模型与简体中文/英文核心字体随安装版离线提供；若翻译为日/韩/繁体中文，首次用到时自动按需下载对应字体至用户缓存目录。在线翻译服务仍需网络和用户配置；离线模型仅用于 PDF 版面识别，不是内置翻译大模型。

Python 进程只写用户数据目录；启动、退出、取消和 Job Object 回收由桌面边界管理。端口冲突不会终止其他进程。自启写入失败仅读回真实状态，不重复注册或回滚写入。通知入口按需创建且不覆盖已有快捷方式。
