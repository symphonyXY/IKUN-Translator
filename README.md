<div align="center">

<img src="assets/icons/app-512.png" width="104" alt="IKUN Translator 图标" />

<h1>IKUN Translator</h1>

<p><strong>面向 Windows 11 的新一代 Zotero 论文翻译桌面端</strong></p>
<p>秒开启动 · 64 位多线程流式离线安装 · 1:1 Apple Liquid Glass · 实时悬浮进度胶囊</p>

<p>
  <img src="https://img.shields.io/badge/Version-1.1.0-1d1d1f?style=flat-square" alt="Version 1.1.0" />
  <img src="https://img.shields.io/badge/Windows_11-x64-1d1d1f?style=flat-square" alt="Windows 11 x64" />
  <img src="https://img.shields.io/badge/Zotero_PDF2zh-v4.4.4-3a3a3c?style=flat-square" alt="Zotero PDF2zh v4.4.4" />
  <img src="https://img.shields.io/badge/License-AGPL--3.0-3a3a3c?style=flat-square" alt="AGPL-3.0" />
</p>

<p>
  <a href="https://github.com/symphonyXY/IKUN-Translator/releases/latest"><strong>下载安装版</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#交互演示">交互演示</a>
  &nbsp;&middot;&nbsp;
  <a href="#界面画廊">界面画廊</a>
  &nbsp;&middot;&nbsp;
  <a href="#快速上手">快速上手</a>
  &nbsp;&middot;&nbsp;
  <a href="docs/usage.md">使用指南</a>
  &nbsp;&middot;&nbsp;
  <a href="docs/troubleshooting.md">故障排查</a>
</p>

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/images/overview-light.png" />
  <img src="docs/images/overview-light.png" width="960" alt="IKUN Translator 1.0.0 主界面概览：内置翻译引擎、Zotero 11 联动与实时进度" />
</picture>

</div>

---

## 全新 1.1.0：极速架构 + 完整 OmniPaper 论文工作台

**IKUN Translator 1.1.0** 将 Zotero PDF2zh `v4.4.4` 服务端、OmniPaper 论文源码重排引擎、Python 3.12 运行环境、版面识别 AI 模型与简体中文/英文核心字体整合为开箱即用的原生 Windows 11 桌面应用。装完即可连接 Zotero 翻译普通 PDF 或 arXiv / 本地 LaTeX 源码论文、实时追踪进度并导回双语对照 PDF，全程无命令行黑框、无环境折腾。

> **离线与网络边界**：面向 **Windows 11 x64**，无需额外安装 Python、Node.js 或 VC++ 运行库。普通 PDF 翻译所需的版面模型、简中/英文核心字体与运行库 100% 离线随包提供；若翻译为日/韩/繁体中文，首次用到时自动按需补齐对应字体。使用 OmniPaper 重新排版 LaTeX 源码时，若本机未装 TeX 环境，可在工作台或 Zotero 面板按需一键安装 TinyTeX。在线翻译服务仍需网络，使用商业 API 需填入个人密钥；本软件未预装 Ollama / Xinference 或本地大模型（如需纯本地离线翻译，可在 Zotero 或工作台勾选「腾讯混元 Hy-MT3」按需下载约 2 GB 模型），也不含 Zotero 主程序。

### 性能与架构亮点（实机测量）

| 指标 | 1.1.0 实机表现 | 核心优化机制 |
| --- | --- | --- |
| **窗口冷启动** | 首屏亮窗 **`~0.15 – 0.31 秒`** | 主进程关键路径前置并延后托盘初始化；`app.asar` 轻量化；「论文工作台」等子视图按需懒挂载 |
| **引擎与环境就绪** | 双引擎就绪 **`~0.5 秒`**，Zotero 探测 **`< 0.2 秒`** | `pymupdf` / `pypdf` 透明懒加载（上游源码零改动）；纯原生注册表 + PE 版本头替代开机 PowerShell 扫描 |
| **极速流式安装** | 64 位 6 路流式解压，落盘文件精简至千个量级 | 向导本体 ~300 KB 免预扫双击秒开；PE 尾部 6 路全核并行 Zstd 零中转直释 + 实时百分比/速度 + 完成页一键启动 |
| **全面环境体检** | **7 项全绿校验仅需 `~5 秒`** | 混合 Python 运行库 3,359 个脚本收进统一零压缩归档（仅 `833` 文件）+ 168 项中英核心离线资源 |

### 核心特性

| 维度 | 体验细节 |
| --- | --- |
| **1:1 Apple Liquid Glass 光学界面** | 6 层光学材质体系，默认钛金石墨强调色，开放苹果蓝、靛青、清碧 4 款高对比强调色，支持跟随系统 / 浅色 / 深色 / 夜间护眼 4 档外观与 0–100% 无级透度调节，无灵动岛干扰。 |
| **Zotero 实时精准联动** | 内置官方 Zotero PDF2zh `v4.4.4` 离线 `.xpi` 插件，支持 `Alt+P` 快捷切配置、一键检测与原子安装；概览页实时区分运行中（绿）、未运行（中性灰）、待配置（橙黄）与异常（红），开关 Zotero 自动同步。 |
| **内嵌 OmniPaper 论文工作台** | 同步接入上游 OmniPaper 引擎并在侧栏内嵌「论文工作台」，支持 arXiv 自动抓源码与任意本地 LaTeX 压缩包重排翻译、段落双语对照与仅重试排版，自动跟随浅色/深色/夜间护眼主题。 |
| **悬浮进度胶囊与托盘伴侣** | 翻译进行时自动浮现可拖动圆角进度胶囊，实时展示解析与翻译阶段；支持关闭收进系统托盘、完成/异常原生系统通知与可选开机静默自启。 |
| **分步环境体检与离线修复** | 一键完成运行库、核心离线资源、引擎健康、端口占用、Zotero 与插件 7 项错峰 SHA-256 校验，支持随时取消、同版本离线包修复与脱敏诊断包导出（附启动毫秒级指标）。 |
| **手动按需的应用内更新** | 严守零后台静默联网原则；仅在手动点击检测时连接 GitHub，下载全程核对 `SHA256SUMS.txt` 指纹，校验通过后自动停服并拉起覆盖升级。 |

---

## 交互演示

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/demo-appearance.gif" width="100%" alt="IKUN Translator 1.0.0 液态玻璃多主题与 4 款系统强调色实时切换" />
      <br />
      <sub><strong>液态玻璃光学材质</strong> · 浅色 / 深色 / 夜间护眼与 4 款强调色无级透度实时切换</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/demo-workflow.gif" width="100%" alt="IKUN Translator 1.0.0 工作空间导航、7 项全绿体检与外观联动演示" />
      <br />
      <sub><strong>工作空间全览</strong> · 可打断物理弹簧导航、7 项全绿体检与深浅切换</sub>
    </td>
  </tr>
</table>

<div align="center">
  <br />
  <img src="docs/images/pill.png" width="760" alt="IKUN Translator 1.0.0 浅色与深色模式悬浮进度胶囊实拍效果" />
  <br />
  <sub><strong>悬浮进度胶囊</strong> · 浅色与深色模式自动适配，自由拖动记忆位置，不遮挡论文阅读</sub>
</div>

---

## 界面画廊

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/overview-dark.png" width="100%" alt="IKUN Translator 1.0.0 深色模式主界面概览" />
      <br />
      <sub><strong>概览（深色模式）</strong> · 本地引擎状态、Zotero 11 实时联动与任务概览</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/tasks.png" width="100%" alt="IKUN Translator 1.0.0 翻译任务与历史记录页面" />
      <br />
      <sub><strong>翻译任务</strong> · 实时进度追踪、取消任务、历史筛选与译文目录直达</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/environment.png" width="100%" alt="IKUN Translator 1.0.0 环境配置与 7 项全绿全面体检页面" />
      <br />
      <sub><strong>环境配置</strong> · 7 项全绿实时 SHA-256 体检（832 运行库 + 168 核心资源）与插件安装</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/settings.png" width="100%" alt="IKUN Translator 1.0.0 外观、液态玻璃与常规设置页面" />
      <br />
      <sub><strong>设置</strong> · 外观主题、无级透度滑块、物理动效、常规行为与程序更新</sub>
    </td>
  </tr>
</table>

---

## 下载与安装

前往 [最新 Release](https://github.com/symphonyXY/IKUN-Translator/releases/latest) 下载 Windows 11 x64 单文件离线安装版：

| 文件 | 说明 |
| --- | --- |
| `IKUN-Translator-Setup-1.1.0-x64.exe` | Windows 11 x64 单文件 64 位流式离线安装程序。中文向导双击秒开，支持自选目录，仅为当前用户安装，无需管理员权限，安装完成支持勾选立即启动。 |
| `SHA256SUMS.txt` | 同版本安装包的 SHA-256 完整性校验清单。 |

- **后台与退出行为**：关闭主窗口默认最小化至系统托盘继续服务 Zotero；单击/双击右下角托盘图标可随时唤出窗口，右键托盘菜单可选择“彻底退出”。卸载默认保留个人数据，也可在卸载向导中选择一并清除。
- **关于 Windows SmartScreen 提示**：开源自制安装包暂未购买商业代码签名。首次双击若出现蓝色“Windows 已保护你的电脑”提示，点击“更多信息 → 仍要运行”即可；运行前可先通过以下命令核对 `SHA256SUMS.txt`：

```powershell
Get-FileHash -Algorithm SHA256 .\IKUN-Translator-Setup-1.1.0-x64.exe
```

---

## 快速上手

1. **安装并启动，确认引擎就绪**
   安装完成后直接保持勾选「立即启动 IKUN Translator」点击完成，等待「概览」右上角显示 **引擎运行中**。
2. **一键连接 Zotero 插件**
   进入侧边栏 **环境配置**，查看 Zotero 与插件状态；如需安装或更新，直接点击安装随包内置的 `v4.4.4` 离线 `.xpi` 插件，并在 Zotero 插件管理器中确认启用。
3. **配置服务地址并开始翻译**
   在 `Zotero → 设置 → PDF2zh` 中，将 **Python 服务器 IP 地址** 设为 `http://127.0.0.1:8890`（若修改过端口请保持两端一致），点击“测试连接”。普通 PDF 选择 `pdf2zh_next`；有 LaTeX 源码的 arXiv 论文可切换 **OmniPaper**（或在 Zotero 中按 `Alt+P` 快速切配置）。也可直接打开侧边栏 **「论文工作台」** 输入 arXiv 编号或导入本地 LaTeX 压缩包试译。

更多使用说明见 [使用指南](docs/usage.md)，常见问题请查阅 [故障排查](docs/troubleshooting.md)。

---

## 数据存储、开发与许可

<details>
<summary><strong>数据存储位置与隐私边界</strong></summary>

<br />

| 数据类别 | 存储路径 |
| --- | --- |
| 译文输出、OmniPaper 工程、缓存、日志与本地模型 | 有可写 D 盘时默认 `D:\IKUN Translator Data`（否则回退至 `%LOCALAPPDATA%\IKUN Translator\`），支持在「设置 → 预览与存储」一键更改目录 |
| 桌面外观与运行偏好 | `%APPDATA%\IKUN Translator\settings.json` |

上游翻译服务配置可能包含个人 API 密钥。反馈问题时请勿上传整个数据目录或私人论文，优先使用「环境配置」内置的脱敏诊断包导出功能（自动剔除已知凭据，并附带脱敏启动毫秒耗时指标）。

</details>

<details>
<summary><strong>从源码运行、测试与打包（开发者）</strong></summary>

<br />

开发环境需 Windows 11 x64、Node.js（22.12+ / 24 LTS / 26）、npm 与 Git。独立 Python 3.12 由准备脚本下载至工作区本地，无需配置全局 Python。

```powershell
npm ci                    # 安装前端与 Electron 依赖
npm run prepare:backend   # 首次准备离线 Python、上游服务端、模型与 .xpi 插件
npm run dev               # 启动开发热重载窗口
```

常用验证与发布命令：

```powershell
npm test                  # 71 项单元与本机集成回归测试
npm run build             # 图标、安装插图、字体校验、类型检查与前端分包构建
npm run verify:backend    # 离线引擎启动、真实裁剪/模拟翻译与取消回归
npm run package:check     # 白名单发布副本与纯净源码包完整性预检（不覆盖已有成品）
npm run package:release   # 构建 64 位流式离线安装版 EXE 与 SHA-256 清单
npm run verify:installer  # 隔离标识的安装、覆盖升级耗时、快捷方式与卸载实测
npm run verify:release    # 隔离数据目录与断网审计下的打包成品终验
```

完整开发约定、流式安装包设计与发布流程见 [开发指南](docs/development.md)。

</details>

<details>
<summary><strong>项目目录结构</strong></summary>

<br />

```text
electron/             主进程入口、desktop/ 窗口与启动打卡、environment/ 原生探测与体检更新
src/app/              页面编排、懒加载路由、导航与共享状态
src/components/       可复用液态玻璃控件
src/features/         概览、翻译任务、环境配置、设置、悬浮胶囊与托盘菜单
src/styles/           6 层 Apple Liquid Glass 样式与主题令牌
src/utils/            二阶可打断物理弹簧与 DOM 缓存版追光微交互原语
assets/               brand/ 品牌原图与 icons/ 派生图标
build/                NSIS 中文向导脚本与离线插图
resources/backend/    Python 桌面适配层（重库懒加载与核心字体预热）与锁定上游服务端
resources/licenses/   第三方许可与来源记录
scripts/              开发、上游检测、release/ 流式打包与实窗验收脚本
tests/                回归测试套件
docs/                 使用指南、架构、开发、故障排查、更新日志与实机图文素材
release/              当前版本离线安装包与 SHA-256 清单（不纳入 Git）
```

详细模块职责见 [架构说明](docs/architecture.md)；后续开发导航见 [AGENTS.md](AGENTS.md)。

</details>

<details>
<summary><strong>参与贡献、版本记录与开源致谢</strong></summary>

<br />

欢迎提交 Issue 与 Pull Request。提交前请阅读 [贡献指南](docs/contributing.md) 并确保 `npm test` 与 `npm run build` 通过。版本详情见 [更新日志](docs/changelog.md) 与 [1.1.0 发布说明](docs/releases/1.1.0.md)。

本项目遵循 [GNU AGPL v3.0](LICENSE) 开源。第三方组件、版面模型、字体与图标库各自遵循其原始许可，详见 [第三方来源说明](docs/third-party-notices.md) 与 `resources/licenses/`。正式安装包随附纯净 `CORRESPONDING-SOURCE.zip`，完整提供本项目及相关上游的对应源码与构建脚本。

感谢以下开源项目及其贡献者：
[Zotero PDF2zh](https://github.com/guaguastandup/zotero-pdf2zh) · [PDFMathTranslate-next](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next) · [BabelDOC](https://github.com/funstory-ai/BabelDOC) · [Electron](https://www.electronjs.org/) · [React](https://react.dev/) · [Lucide](https://lucide.dev/)

</details>
