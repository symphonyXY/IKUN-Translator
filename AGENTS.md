# 后续开发导航

这是 Windows 11 x64 的 Electron + React + TypeScript + Python 应用。用户通过自然语言提出需求，不需要用户手工操作开发工具。版本以 `package.json` 为准。

## 从哪里改

| 需求 | 位置 |
| --- | --- |
| 页面、导航与共享状态 | `src/app/` |
| 具体功能界面 | `src/features/` |
| 通用控件与动效原语 | `src/components/`、`src/utils/` |
| 主题与材质 | `src/styles/`（6 层 Apple Liquid Glass，默认钛金石墨并支持 4 色与无级透度） |
| 生命周期、窗口记忆、托盘、通知和窗口图标 | `electron/main.cjs`、`electron/desktop/`、`electron/windows-branding.cjs` |
| 本地服务与任务状态 | `electron/sidecar.cjs`、`electron/task-hub.cjs` |
| Zotero、分步自检、上游更新检测、离线修复 | `electron/environment/`、`scripts/check-upstream.mjs` |
| Python 桌面适配 | `resources/backend/`；原始上游在其 `upstream/` 中 |
| 品牌原图与图标生成 | `assets/brand/source-original.png`、`scripts/icons.cjs` |
| 打包与源码白名单 | `electron-builder.cjs`、`scripts/release/` |
| 回归测试和实窗验收 | `tests/`、`scripts/verify-*.mjs` |

需要更多细节时阅读 `docs/architecture.md`、`docs/development.md`、`docs/troubleshooting.md`；历史变更见 `docs/changelog.md`。

## 修改与验证

- 先检查 Git 状态，保留已有未提交修改。模块按当前职责维护，不为整理目录改变应用行为。
- 已有本地依赖时直接运行 `npm test` 和 `npm run build`；日常开发用 `npm run dev`。
- `npm start` 使用 `dist/`；若没有该目录，先执行 `npm run build`。
- 修改桌面行为后，按需执行 `verify:desktop`、`verify:appearance`、`verify:companion` 或 `verify:environment`。验收使用独立数据目录，不改真实自启、Zotero 或正式安装。
- 修改打包内容后运行 `npm run package:check`。实际生成离线安装版和绿色版用 `npm run package:release`。
- `verify-taskbar.mjs`、`audit-release.mjs`、`verify-installer-isolated.mjs` 和 `verify-backend.mjs --packaged` 需要打包生成的 `release/win-unpacked/`，该目录清理后需先重新打包。
- 首次缺少依赖时用 `npm ci`、`npm run prepare:backend`。不要因清理而删除已准备的 Python、模型或字体，也不要无故刷新已锁定的上游版本。

## 目录边界

- `src/`、`electron/`、`tests/`、`scripts/`、配置与锁文件、`assets/`、`build/`、`resources/` 是开发和离线打包所需内容。
- `.backend-build/upstream/`、`.backend-build/babeldoc-source/` 是打包对应源码所需的固定上游检出，不能把整个 `.backend-build/` 当作普通缓存删除。
- `node_modules/`、`public/assets/fonts/`、`resources/python-runtime/`、`resources/offline-assets/` 不进入 Git，但本机后续开发仍需要。
- `dist/`、`release/win-unpacked/`、旧版本验收目录、临时 staging、构建日志可重建。`release/` 长期只保留当前版本成品和校验清单，`artifacts/` 只留当前有用的验收报告。
- 根目录仅保留入口说明、agent 导航、许可和工具要求放在根目录的配置；其他说明集中放 `docs/`。临时脚本放 `.backend-build/`，当次工作结束时清理。
- 程序数据在 `%LOCALAPPDATA%/IKUN Translator/`、`%APPDATA%/IKUN Translator/` 或便携程序旁的 `data/`。目录整理不接触这些数据，也不修改工作区外已安装的程序。
- 保留第三方许可和对应源码材料。离线包必须携带全部运行环境、字体、模型及插件。

正式公开版本从 `1.0.0` 开始。发布时同步 `package.json`、锁文件、`docs/changelog.md` 和对应版本的发布说明。`.git/` 内的本机源码快照和仓库重建备份不属于分发内容，也不会随推送上传。
