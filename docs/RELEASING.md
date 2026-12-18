# 维护和发布

## 首次建立独立仓库

如果本项目位于 GitHub Desktop 官方源码树内，请解压 `dist/*-source-v*.zip` 到官方源码树以外，用解压得到的目录作为新仓库根目录。保留隐藏文件 `.gitignore` 和 `.gitattributes`。不要把上游仓库的历史、安装器、英文备份、测试副本、报告、依赖或 dist 目录加入仓库。

源码 ZIP 是便于迁出的快照，打包清单位于 `scripts/build-release.cjs`。增加源码文件时同步更新清单。日后在独立仓库内直接维护即可。

## 本地构建

1. 准备 Windows x64、Windows PowerShell 5.1、Node.js 22.12+ 和 Acorn 8.16.0。推荐运行 `npm install --ignore-scripts`。已有可用 Acorn 时可直接运行下列 Node 命令。
2. 从 [4.0.1 官方发布页](https://github.com/desktop/desktop/releases/tag/release-4.0.1) 获取对应 x64 安装包，保存在 `local/GitHubDesktopSetup-x64-4.0.1.exe`。构建器校验外层安装器、内嵌完整包和资源哈希，全程不执行安装器。
3. 在项目根目录运行以下命令。指定其他文件路径时，将安装器或完整 nupkg 作为第一个参数传给构建命令。

```powershell
node scripts/check.cjs
node scripts/build-release.cjs
```

构建会运行规则检查、生成 ZIP 和 SHA-256、解压 ZIP 并在临时用户目录调用三个 CMD。测试覆盖备份、重复汉化、还原、反向重建、版本不符、资源和词典损坏等情况。只有命令成功退出才使用产物。可运行 `node tests/release.cjs` 单独重测默认产物。自动测试不启动图形界面，发布前建议在独立测试环境中检查菜单、变更、历史、选取和暂存等操作。

## 发布到 GitHub

本次修订建议使用标签 `v4.0.1`。工具版本取自 `package.json`，当前为 `1.0.2`，适用客户端为 4.0.1。

将以下两个文件作为 Release 附件。GitHub 会自动展示标签对应的源码下载链接，无需再上传迁移用的源码 ZIP。

- `GitHubDesktop-zh-CN-vibe-coding-4.0.1-win-x64-v1.0.2.zip`
- `GitHubDesktop-zh-CN-vibe-coding-4.0.1-win-x64-v1.0.2.zip.sha256`

建议把校验文件第一列的值同时贴到发布说明中。用户可在下载目录用 PowerShell 核对。

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\GitHubDesktop-zh-CN-vibe-coding-4.0.1-win-x64-v1.0.2.zip'
```

### 可复制的发布说明

适配新版客户端，修正 Copilot 重试提示中的秒数单位。保留原版文件状态图标颜色和中文提示。

适用于 GitHub Desktop **4.0.1 Windows x64 稳定版**。请下载附件中带有 `win-x64` 的 ZIP，核对 SHA-256 后完整解压。完全退出 GitHub Desktop，双击「一键汉化.cmd」，完成后重新打开客户端。无需安装 Node.js。若需恢复，请退出客户端并运行「还原英文.cmd」。若曾用其他工具汉化，请先用原工具还原。官方客户端更新后，请使用对应版本的汉化包。

## 维护词典

- 参与 CSS 类名、表单值、DOM 标识或逻辑判断的文本应保留原值。把译文放在对应文件的 `display` 组，在 `src/display.cjs` 按 Source Map 和语法结构定位最终显示位置。构建会检查这些位置是否完整且唯一。
- `dictionary/previous.json` 只用于识别和逆向恢复 4.0.0 首版 renderer.js，构建 4.0.1 用户包时不载入该文件。位置以官方英文文件的 UTF-16 偏移为准，`edits` 保存首版特有的替换，`newOnly` 列出反向恢复首版时应跳过的新版位置。修改词典后要同步维护差异，集成测试会用首版 SHA-256 检查重建结果。
- 编辑 `dictionary/glossary.json` 和 `dictionary/zh-CN.json`，保留占位符顺序、访问键及代码标识符。沿用「暂存」「选取」「压缩合并」等术语。
- 若要重新构建 4.0.0 汉化包，请显式传入原安装包路径，例如 `node scripts/build-release.cjs local/GitHubDesktopSetup-x64.exe`。
- 使用 `node src/installer.cjs local/GitHubDesktopSetup-x64-4.0.1.exe --copy` 提取 7 个文件到空的 `samples/4.0.1/`。使用 `node src/desktop.cjs --scan --path samples/4.0.1` 检查待译、保留及未使用的规则。没有待译候选不代表所有动态界面都已覆盖。
- `scripts/extract.cjs` 是历史译文导入工具，仅用于溯源，不参与构建，不要用它覆盖现有词典。
- 适配新版时重新核实官方包来源和哈希，更新安装器读取逻辑、原始资源哈希、版本断言、源码行号、测试数据和发布说明。扫描、人工审核并完成回归测试后再发布。不要仅改版本号或跳过校验。
