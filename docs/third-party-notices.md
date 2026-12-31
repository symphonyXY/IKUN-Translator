# 第三方来源与分发材料

本文中的文件路径均相对于项目或分发包根目录。

- Zotero PDF2zh：guaguastandup/zotero-pdf2zh，AGPL-3.0；固定提交见 `resources/backend-manifest.json`。保留原始 `server/` 源码及 `resources/backend/UPSTREAM-LICENSE`。桌面适配在相邻的 bootstrap.py、desktop_runtime.py、sitecustomize.py，与上游文件分离。分发包的 CORRESPONDING-SOURCE.zip 提供本应用代码及上游 server、plugin、tools 源码。
- OmniPaper 随附字体（SIL OFL 1.1）：上游 `server/omni_fonts/` 与 `server/omni_paper/` 随附宋体、黑体、霞鹜文楷、日文（Zen Old Mincho）及韩文字体压缩包与原始许可文件（`*-OFL.txt`），原样随上游目录保留。
- pdf2zh_next 2.10.2 / BabelDOC 0.8.2 / PyMuPDF 1.28.2 / httpx：保留各 wheel 的 `.dist-info`、许可和 Python 源码。不同组件的许可证不能由主应用许可证替代；完整包名、版本及元数据声明见 `resources/python-packages.json`。
- Python 3.12：astral-sh/python-build-standalone 的 Windows x64 官方 GitHub 发布；保留 runtime/LICENSE.txt，来源和 SHA-256 见 manifest。
- BabelDOC 资产：依照 0.8.2 内置资产清单从 BabelDOC-Assets、DocLayout-YOLO-DocStructBench-onnx 上游及其指定镜像下载，逐个校验 SHA3-256。随包资产清单另记录 SHA-256。模型卡声明 Apache-2.0，已保存模型卡、Apache 许可和原项目的独立许可；字体的 OFL/Unlicense/原始说明、Adobe CMap 和 tiktoken 许可保存在 `resources/licenses/`，来源及哈希见其 sources.json。字体和模型不因打包而改变其原有许可。
- MSVC：除独立 Python 自带 vcruntime140*.dll 外，msvcp140.dll 和 vcomp140.dll 来自已安装 scikit-learn wheel 的 sklearn/.libs，原样放置于 Python 根目录，以免依赖系统全局运行库。其再分发声明保存在 `python-runtime/Lib/site-packages/scikit_learn-*.dist-info/licenses/COPYING`。
- Electron / Chromium：离线分发保留 Electron LICENSE、LICENSES.chromium.html 及运行时所需文件。

对外发布时须保留这些许可材料和对应源码，并按各组件（包括 AGPL 组件、模型和字体）的具体条款提供所需授权、署名和源码获取方式。此文件是材料索引，不是统一授权声明。本次发布仅提供离线 NSIS 安装包，未进行商业代码签名。

## AGPL-3.0 署名与对应源码

- **zotero-pdf2zh / Zotero PDF2zh**：guaguastandup 及贡献者，https://github.com/guaguastandup/zotero-pdf2zh ，AGPL-3.0。固定版本与提交在 backend-manifest.json；原始许可在 resources/backend/UPSTREAM-LICENSE，插件和服务端对应源码在 CORRESPONDING-SOURCE.zip。
- **pdf2zh_next / PDFMathTranslate-next 2.10.2**：awwaawwa 及 PDFMathTranslate-next 贡献者，https://github.com/PDFMathTranslate-next/PDFMathTranslate-next ，AGPL-3.0。原始许可及作者声明保留在 python-runtime/Lib/site-packages/pdf2zh_next-2.10.2.dist-info/licenses/，源代码同时保留于运行库及源码 ZIP。
- **BabelDOC 0.8.2**：funstory-ai / BabelDOC 贡献者，https://github.com/funstory-ai/BabelDOC ，AGPL-3.0。原始 AGPL LICENSE 和元数据保留在 python-runtime/Lib/site-packages/babeldoc-0.8.2.dist-info/，对应 Python 源码同时保留于运行库及源码 ZIP。

这些署名不会把第三方代码改为闭源或改换许可。分发者应连同程序保留这些许可与对应源码材料，并履行 AGPL-3.0 的源码提供义务。程序的桌面适配修改位于 electron/ 和 resources/backend/；原始上游服务端保留不变。

界面离线后备字体为 Source Han Sans CN（思源黑体），原始 SIL OFL 声明位于 resources/licenses/SourceHan-LICENSE.txt。React、React DOM、Lucide 的许可由各自上游提供，随源码包保留许可文本。Windows SmartScreen 可能提示未知发布者：这是未签名状态，务必核对可信来源与 SHA256SUMS.txt，确认后再选择“更多信息 → 仍要运行”，不需要关闭系统安全功能。
