<p align="center">
  <img src="assets/icons/app-512.png" width="112" alt="IKUN Translator 图标" />
</p>
<h1 align="center">IKUN Translator</h1>
<p align="center">面向 Windows 的 Zotero 论文翻译伴侣</p>
<p align="center">中文译文 · 双语对照 · 实时进度 · 离线依赖</p>

IKUN Translator 将 Zotero PDF2zh 服务端、Python 运行环境、版面识别模型和字体打包为桌面应用。安装后连接 Zotero，即可翻译 PDF、查看任务进度、管理译文，并检查本机环境。

**支持 Windows 11 x64。** 目标电脑无需另装 Python、Node.js 或 VC++ 运行库。安装与引擎依赖离线提供；在线翻译服务仍需网络，使用 API 的服务需配置自己的密钥。本项目不包含本地翻译大语言模型，也不包含 Zotero 主程序。

<p align="center">
  <img src="docs/images/overview.png" alt="IKUN Translator 浅色模式概览：引擎状态、Zotero 连接和翻译任务" width="960" />
</p>

## 功能

- **Zotero 联动**：在 PDF 附件上发起翻译，将中文和双语 PDF 导回原条目。
- **任务与历史**：查看真实进度、取消任务、搜索记录和打开译文目录。
- **桌面伴侣**：系统托盘、翻译进度悬浮胶囊、完成通知和可选开机自启。
- **环境自检**：检查引擎、端口、模型、字体、Zotero 和插件；支持从完整离线包修复资源。
- **离线插件**：随包提供 Zotero PDF2zh XPI，可通过界面安装或手动导入。
- **两种分发方式**：安装版自动创建应用入口；绿色版将数据保存在程序旁，便于迁移。

## 安装

从 [最新 Release](https://github.com/symphonyXY/IKUN-Translator/releases/latest) 下载所需文件；[历史版本](https://github.com/symphonyXY/IKUN-Translator/releases)保留在 GitHub。从源码构建的文件位于 `release/`。

| 文件 | 用途 |
| --- | --- |
| `IKUN-Translator-Setup-<版本>-x64.exe` | 推荐。按中文向导安装，可选择目录，仅为当前用户安装，无需管理员权限。 |
| `IKUN-Translator-Portable-<版本>-x64.zip` | 完整解压到可写文件夹后，运行 `IKUN Translator.exe`。保留 `portable.flag`，移动时携带整个目录。 |
| `SHA256SUMS.txt` | 核对下载文件的 SHA-256。 |

安装版覆盖升级保留设置与译文。关闭主窗口默认收进托盘；需要完全停止时，选择托盘菜单的“彻底退出”。卸载默认保留个人数据。

安装包目前未进行商业代码签名。若 SmartScreen 提示未知发布者，请先确认发布来源可信，并将文件哈希与同一版本的 `SHA256SUMS.txt` 核对。哈希用于检查文件完整性，不能代替可信来源。

```powershell
Get-FileHash -Algorithm SHA256 .\IKUN-Translator-Setup-1.0.0-x64.exe
```

## 快速上手

1. 打开 IKUN Translator，等待概览显示“引擎运行中”。
2. 打开“Zotero 与自检”，检查 Zotero 和 PDF2zh 插件状态。需要时安装随包提供的离线插件，并在 Zotero 中确认启用。
3. 在 Zotero → 设置 → PDF2zh，将 **Python 服务器 IP 地址**设为 `http://127.0.0.1:8890`，点击“测试连接”。引擎选择 `pdf2zh_next`。
4. 配置所选翻译服务。模型 API 地址与密钥应填在翻译服务配置中。
5. 选中一篇短论文的 **PDF 附件**，通过 PDF2zh 右键菜单发起翻译。按需生成中文（mono）和双语（dual）附件。

如果修改了引擎端口，请同步修改 Zotero 中的服务器地址。详细操作见[使用指南](docs/usage.md)，连接与图标问题见[故障排查](docs/troubleshooting.md)。

## 从源码运行

开发环境需要 Windows x64、支持 Vite 8 的 Node.js（建议 22.12+ 或 24 LTS）、npm 和 Git。首次准备依赖需要网络；Python 由准备脚本下载，无需全局安装。

```powershell
npm ci
npm run prepare:backend
npm run dev
```

已准备过后端资源时，可直接运行 `npm run dev`。生产界面预览使用 `npm run build` 后执行 `npm start`。

### 测试与打包

```powershell
npm test                  # 单元与本机集成回归
npm run build             # 图标、安装插图、字体、类型检查和前端构建
npm run package:release   # 构建离线安装版、绿色版及 SHA-256 清单
npm run verify:release    # 在独立数据目录验收最终绿色包
```

成品位于 `release/`。安装器采用 ZIP 直接解压，优先减少安装时的文件写入和解压耗时；它的体积可能大于 LZMA 安装包。完整命令、后端版本锁定和验收边界见[开发指南](docs/development.md)。

## 项目结构

```text
electron/             主进程入口、desktop/ 系统能力与本地服务管理
src/app/              页面编排、导航与共享状态
src/components/       可复用界面控件
src/features/         概览、任务、设置、自检与悬浮胶囊
src/styles/           按职责拆分的样式与配色
assets/               brand/ 品牌原图与 icons/ 派生图标
build/                安装向导脚本与品牌插图
resources/backend/    Python 桌面适配与上游许可
resources/licenses/   第三方许可与来源记录
scripts/              命令入口；release/ 构建阶段；lib/ 共用工具
tests/                回归测试
docs/                 使用、开发、故障排查及当前版本发布说明
release/              当前版本成品与清单；发布成功后自动清理已归档的旧包，不纳入 Git
```

后续让 agent 开发时，从 [AGENTS.md](AGENTS.md) 开始；目录职责见[架构说明](docs/architecture.md)。运行环境、模型和大型构建产物由脚本准备，不直接提交到仓库。

`release/` 长期保留最新安装包和绿色包。`dist/`、`release/win-unpacked/` 是可重新生成的构建目录，清理后分别运行 `npm run build`、`npm run package:release` 恢复。测试、锁文件和离线依赖为后续修改与排错保留。

## 数据存储

| 模式 | 位置 |
| --- | --- |
| 安装版：缓存、日志、任务历史与译文 | `%LOCALAPPDATA%\IKUN Translator\` |
| 安装版：桌面偏好 | `%APPDATA%\IKUN Translator\settings.json` |
| 绿色版：全部个人数据 | 程序目录下的 `data\` |

上游翻译服务配置可能包含 API 密钥。反馈问题时请移除密钥、Token、私人论文和其他个人信息；应用提供的诊断导出会限制内容并对已知凭据脱敏。

## 参与贡献

欢迎提交问题和 Pull Request。请先阅读[贡献指南](docs/contributing.md)，附上复现步骤、版本与必要的脱敏信息。提交前运行 `npm test` 和 `npm run build`。

版本从 **1.0.0** 开始，变更见[更新日志](docs/changelog.md)，首版发布说明见 [1.0.0](docs/releases/1.0.0.md)。本机验收边界见[开发指南](docs/development.md)。

## 许可与致谢

本项目以 [GNU AGPL v3.0](LICENSE) 发布。第三方组件、模型、字体和图标库分别遵循各自许可，详见[第三方来源说明](docs/third-party-notices.md) 与 `resources/licenses/`。分发包附带 `CORRESPONDING-SOURCE.zip`，保留应用及相关上游源码和构建脚本。

感谢 [Zotero PDF2zh](https://github.com/guaguastandup/zotero-pdf2zh)、[PDFMathTranslate-next](https://github.com/PDFMathTranslate-next/PDFMathTranslate-next)、[BabelDOC](https://github.com/funstory-ai/BabelDOC)、[Electron](https://www.electronjs.org/)、[React](https://react.dev/) 与 [Lucide](https://lucide.dev/) 及其贡献者。
