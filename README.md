<div align="center">

<img src="assets/icons/app-512.png" width="104" alt="IKUN Translator 图标" />

<h1>IKUN Translator</h1>

<p><strong>面向 Windows 11 的 Zotero 论文翻译桌面端</strong></p>
<p>内置离线引擎与版面模型 · 中文译文与双语对照 · 液态玻璃交互 · 实时进度胶囊</p>

<p>
  <img src="https://img.shields.io/badge/Windows_11-x64-1d1d1f?style=flat-square" alt="Windows 11 x64" />
  <img src="https://img.shields.io/badge/离线依赖-开箱即用-1d1d1f?style=flat-square" alt="离线依赖 开箱即用" />
  <img src="https://img.shields.io/badge/Zotero_PDF2zh-v4.3.5-3a3a3c?style=flat-square" alt="Zotero PDF2zh v4.3.5" />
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
  <img src="docs/images/overview-light.png" width="960" alt="IKUN Translator 主界面概览：内置翻译引擎状态、Zotero 连接与实时进度" />
</picture>

</div>

---

## 为专注科研阅读而造

**IKUN Translator** 将 Zotero PDF2zh 服务端、Python 3.12 运行环境、版面识别 AI 模型与中文字体 100% 离线打包为原生 Windows 桌面应用。装完即可连接 Zotero 翻译英文论文，实时追踪进度并回写译文，彻底告别命令行窗口、环境配置与依赖冲突。

> **离线与网络边界**：支持 **Windows 11 x64**。目标电脑无需另装 Python、Node.js 或 VC++ 运行库；程序安装与版面识别引擎完全离线运行。在线翻译服务仍需网络，使用商业 API 需填入自己的密钥。本项目不包含本地翻译大语言模型，也不包含 Zotero 主程序。

### 核心特性

| 维度 | 体验细节 |
| --- | --- |
| **开箱即用，零环境折腾** | 内置独立 Python 3.12、`pdf2zh_next 2.10.2`、`BabelDOC 0.8.2`、`PyMuPDF 1.28.2` 及 187 项版面识别模型与中文字体，安装完成即启动本地服务。 |
| **Apple Liquid Glass 光学界面** | 默认钛金石墨强调色，提供苹果蓝、靛青、清碧 4 款高对比强调色，支持跟随系统 / 浅色 / 深色 / 夜间护眼 4 档外观与 0–100% 无级透度调节。 |
| **Zotero 无缝联动** | 随包内置官方 Zotero PDF2zh `v4.3.5` 离线 `.xpi` 插件，界面内一键检测与安装；在 Zotero 中右键 PDF 附件即可生成中文与双语对照 PDF 并导回原条目。 |
| **轻量悬浮进度胶囊** | 翻译进行时自动浮现可拖动进度胶囊，实时展示解析与翻译阶段；支持最小化到系统托盘、完成/异常原生系统通知与可选开机静默自启。 |
| **分步环境体检与离线修复** | 一键完成运行库、离线模型、引擎健康、端口占用、Zotero 与插件 7 项错峰 SHA-256 校验，支持随时取消与脱敏诊断包导出。 |
| **手动按需的应用内更新** | 严守零后台静默联网原则；仅在手动点击检测时连接 GitHub，下载过程中严格核对 `SHA256SUMS.txt` 指纹，校验通过后自动停服并拉起覆盖升级。 |

---

## 交互演示

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/demo-appearance.gif" width="100%" alt="液态玻璃多主题、强调色与透度实时切换演示" />
      <br />
      <sub><strong>液态玻璃光学材质</strong> · 浅色 / 深色 / 护眼与 4 款系统强调色实时切换</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/demo-workflow.gif" width="100%" alt="工作空间物理弹簧导航与悬浮进度胶囊联动演示" />
      <br />
      <sub><strong>工作空间与桌面伴侣</strong> · 可打断弹簧导航切换与悬浮进度胶囊预览</sub>
    </td>
  </tr>
</table>

<div align="center">
  <br />
  <img src="docs/images/pill.png" width="760" alt="浅色与深色模式下的悬浮进度胶囊实拍效果" />
  <br />
  <sub><strong>悬浮进度胶囊</strong> · 浅色与深色模式自动适配，拖动即记忆位置，不影响论文阅读</sub>
</div>

---

## 界面画廊

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/overview-dark.png" width="100%" alt="深色模式主界面概览" />
      <br />
      <sub><strong>概览（深色模式）</strong> · 本地引擎状态、Zotero 连接与实时任务流</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/tasks.png" width="100%" alt="翻译任务与历史记录页面" />
      <br />
      <sub><strong>翻译任务</strong> · 实时进度追踪、取消任务、历史筛选与译文目录直达</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/environment.png" width="100%" alt="环境配置与七项全面体检页面" />
      <br />
      <sub><strong>环境配置</strong> · 7 项实时 SHA-256 体检与 Zotero 离线插件一键安装</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/settings.png" width="100%" alt="外观、液态玻璃与程序更新设置页面" />
      <br />
      <sub><strong>设置</strong> · 外观主题、无级透度滑块、物理动效、常规行为与程序更新</sub>
    </td>
  </tr>
</table>

---

## 下载与安装

前往 [最新 Release](https://github.com/symphonyXY/IKUN-Translator/releases/latest) 下载离线安装程序（[历史版本](https://github.com/symphonyXY/IKUN-Translator/releases) 均保留在 GitHub）。本项目仅提供标准离线安装版，已停止分发绿色便携版。

| 文件 | 说明 |
| --- | --- |
| `IKUN-Translator-Setup-<版本>-x64.exe` | Windows 11 x64 完整离线安装程序。中文向导安装，支持自选安装目录，仅为当前用户安装，无需管理员权限。 |
| `SHA256SUMS.txt` | 同版本安装包的 SHA-256 完整性校验清单。 |

- **无损覆盖升级**：直接运行新版安装程序即可覆盖升级，保留全部个人设置、任务历史与译文；也可在应用内「设置 → 程序更新」一键检测并校验升级。
- **后台与退出行为**：关闭主窗口默认最小化至系统托盘继续服务 Zotero；需要完全停止本地引擎时，请通过托盘菜单选择“彻底退出”。卸载程序默认保留个人数据。
- **关于 Windows SmartScreen 提示**：安装包目前未进行商业代码签名。如遇未知发布者提示，请先确认下载自本仓库官方 Release，并使用下方命令核对同版本 `SHA256SUMS.txt`：

```powershell
Get-FileHash -Algorithm SHA256 .\IKUN-Translator-Setup-1.2.0-x64.exe
```

---

## 快速上手

1. **启动并确认引擎就绪**
   打开 IKUN Translator，等待「概览」右上角显示 **引擎运行中**（首次启动会自动准备内置离线模型与字体）。
2. **安装并连接 Zotero 插件**
   进入侧边栏 **环境配置**，查看 Zotero 与插件状态；如需安装或升级，直接点击安装随包内置的 `v4.3.5` 离线 `.xpi` 插件，并在 Zotero 中确认启用。
3. **配置服务并开始翻译**
   在 `Zotero → 设置 → PDF2zh` 中，将 **Python 服务器 IP 地址** 设为 `http://127.0.0.1:8890`（若修改过端口请保持两端一致），点击“测试连接”，引擎选择 `pdf2zh_next` 并配置所选翻译服务。随后右键任意文献的 **PDF 附件** 即可发起中文（mono）或双语（dual）翻译。

更多使用技巧见 [使用指南](docs/usage.md)，遇到端口冲突、连接异常或权限问题请查阅 [故障排查](docs/troubleshooting.md)。

---

## 数据存储、开发与许可

<details>
<summary><strong>数据存储位置与隐私边界</strong></summary>

<br />

| 数据类别 | 存储路径 |
| --- | --- |
| 缓存、日志、任务历史与译文输出 | `%LOCALAPPDATA%\IKUN Translator\` |
| 桌面外观与运行偏好 | `%APPDATA%\IKUN Translator\settings.json` |

上游翻译服务配置可能包含 API 密钥。反馈问题时请勿直接上传整个数据目录或私人论文；优先使用「环境配置」内置的脱敏诊断包导出功能（自动剔除已知凭据），提交前仍建议人工复核。

</details>

<details>
<summary><strong>从源码运行、测试与打包（开发者）</strong></summary>

<br />

开发环境需 Windows x64、Node.js（建议 22.12+ 或 24 LTS，满足 Vite 8 要求）、npm 与 Git。Python 3.12 由准备脚本自动下载至项目本地，无需全局安装。

```powershell
npm ci                    # 安装前端与 Electron 依赖
npm run prepare:backend   # 首次准备离线 Python、上游服务端、模型与 .xpi 插件
npm run dev               # 启动开发热重载窗口
```

已准备过离线后端资源时可直接运行 `npm run dev`；生产界面本地预览可执行 `npm run build` 后运行 `npm start`。

```powershell
npm test                  # 单元与本机集成回归测试
npm run build             # 图标、安装插图、离线字体、类型检查与前端构建
npm run check:upstream    # 只读检测上游 zotero-pdf2zh 仓库变更与适配层契约
npm run verify:backend    # 离线引擎启动、真实裁剪/模拟翻译与取消回归
npm run package:check     # 白名单发布副本与对应源码包完整性预检（不覆盖已有安装包）
npm run package:release   # 构建 Windows x64 离线安装版 EXE 与 SHA-256 清单
npm run verify:release    # 在隔离数据目录验收打包载荷
```

完整开发约定、版本锁定策略与发布流程见 [开发指南](docs/development.md)。

</details>

<details>
<summary><strong>项目目录结构</strong></summary>

<br />

```text
electron/             主进程入口、desktop/ 系统集成、environment/ 自检与更新
src/app/              页面编排、导航与共享状态
src/components/       可复用液态玻璃控件
src/features/         概览、翻译任务、环境配置、设置、悬浮胶囊与托盘菜单
src/styles/           6 层 Apple Liquid Glass 样式与主题令牌
src/utils/            二阶可打断物理弹簧与追光微交互原语
assets/               brand/ 品牌原图与 icons/ 派生图标
build/                NSIS 安装向导脚本与离线插图
resources/backend/    Python 桌面适配层与锁定上游服务端
resources/licenses/   第三方许可与来源记录
scripts/              开发、上游检测、release/ 构建与实窗验收脚本
tests/                回归测试套件
docs/                 使用指南、架构、开发、故障排查、更新日志与实机图文素材
release/              当前版本离线安装包与 SHA-256 清单（不纳入 Git）
```

详细模块职责见 [架构说明](docs/architecture.md)；使用 AI 编程助手继续迭代时可从 [AGENTS.md](AGENTS.md) 开始。

</details>

<details>
<summary><strong>参与贡献、版本记录与开源致谢</strong></summary>

<br />

欢迎提交 Issue 与 Pull Request。提交前请阅读 [贡献指南](docs/contributing.md) 并确保 `npm test` 与 `npm run build` 通过。历史版本迭代详见 [更新日志](docs/changelog.md) 与 [发布说明](docs/releases/1.2.0.md)。

本项目遵循 [GNU AGPL v3.0](LICENSE) 开源。第三方组件、版面模型、字体与图标库各自遵循其原始许可，详见 [第三方来源说明](docs/third-party-notices.md) 与 `resources/licenses/`。正式安装包随附 `CORRESPONDING-SOURCE.zip`，完整提供本项目及相关上游的对应源码与构建脚本。

感谢以下开源项目及其贡献者：
[Zotero PDF2zh](https://github.com/guaguastandup/zotero-pdf2zh) · [PDFMathTranslate-next](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next) · [BabelDOC](https://github.com/funstory-ai/BabelDOC) · [Electron](https://www.electronjs.org/) · [React](https://react.dev/) · [Lucide](https://lucide.dev/)

</details>
