# ！！！下面的都不用看，纯AI生成的，直接去 [Releases](https://github.com/RoachLin/GitHubDesktop-zh-CN-vibe-coding/releases)，找到对应版本，根据文字说明汉化即可！！！

# GitHubDesktop-zh-CN-vibe-coding

为 **GitHub Desktop 4.0.1（Windows x64）** 提供简体中文界面。保留官方客户端，离线替换本机界面文案，支持备份和还原英文。社区维护，与 GitHub 官方无隶属关系。

## 下载与使用

1. 在本仓库的 **Releases** 中下载名称包含 `4.0.1-win-x64` 的 ZIP。GitHub 自动生成的 `Source code` 是开发源码。
2. 确认已安装官方 [GitHub Desktop 4.0.1](https://github.com/desktop/desktop/releases/tag/release-4.0.1)，完全退出程序。
3. 将 ZIP **全部解压**，保留 `data` 目录。双击 **一键汉化.cmd**，看到成功提示后重新打开 GitHub Desktop。

本版适配 GitHub Desktop 4.0.1，保留原版文件状态图标颜色，修正 Copilot 重试提示中的时间单位。客户端升级后请重新运行对应版本的 **一键汉化.cmd**。

用户版仅使用系统自带的 CMD 和 Windows PowerShell 5.1，无需安装 Node.js、VS Code、Git 或其他依赖。默认安装路径通常无需管理员权限。只运行来源可信、校验值相符的包。CMD 为本次 PowerShell 进程指定 `-ExecutionPolicy Bypass`，不更改系统或用户的长期执行策略。受管理设备可能限制脚本运行。

| 用户版入口 | 作用 |
| --- | --- |
| 一键汉化.cmd | 核对版本、原始资源及映射文件，保存英文备份并写入中文。重复运行会跳过相同内容。 |
| 检查状态.cmd | 显示安装版本、三个文件的状态和备份目录，不改写客户端。 |
| 还原英文.cmd | 完全退出客户端后运行，恢复英文并保留备份。 |

## 适用范围和备份

工具在 `%LOCALAPPDATA%\GitHubDesktop` 中按版本号选择最新稳定版，仅接受本包对应的 4.0.1 资源。只替换 `resources\app` 中的 `main.js`、`renderer.js`、`crash.js`。不会读写用户仓库、启动客户端、联网下载或常驻后台。

用户版英文备份位于 `%LOCALAPPDATA%\GitHubDesktop-zh-CN-vibe-coding\backups\4.0.1`。更换解压目录不影响备份。如果文件与本包的中文版逐字节匹配，缺少备份时也能通过可逆词典重建原文并校验 SHA-256。

- **客户端已经更新**：下载与新版本匹配的汉化包。旧版补丁会停止，不会尝试覆盖新版。
- **使用过其他汉化**：请先使用原来的工具还原。遇到校验失败时保留备份和错误信息。
- **仍然看到英文**：Git 原始输出、仓库内容、部分专有名词等会保留原文。反馈时请注明客户端版本、界面位置及已遮盖隐私的截图。
- **无法运行**：请确认已完整解压、客户端已完全退出，并查看 CMD 窗口中的报错。受组织策略限制时请联系管理员。

## 参与开发

开发版根据 JavaScript 语法树和 Source Map 定位文案，避免全局替换 Git 命令、内部标识符或默认提交信息。构建时将审核过的替换位置、英中文本和校验值写入专用词典，用户端只需应用和验证这些替换。

| 路径 | 内容 |
| --- | --- |
| [dictionary](dictionary) | 通用术语、按源码位置和上下文匹配的中文规则、官方资源哈希 |
| [src](src) | Node.js 翻译引擎、安装包读取和开发版命令行工具 |
| [release](release) | 用户版 PowerShell 脚本和使用说明 |
| [scripts](scripts) | 检查、历史词典导入和打包工具 |
| [tests](tests) | 解压用户版并运行实际 CMD 的离线集成测试 |

源码根目录的 CMD 是 **开发版**，需要 Node.js 和 Acorn，备份仍保存在项目的 `backups/` 目录。下载 Release 的普通用户不需要配置开发环境。

开发者使用 Windows、Node.js 22.12 或以上版本和 Acorn 8.16.0。将官方 x64 安装器放入 `local/GitHubDesktopSetup-x64-4.0.1.exe` 后，在项目根目录执行以下命令。

```powershell
npm install --ignore-scripts
npm test
npm run build
```

也可以在准备好依赖和安装器后双击 **生成汉化包.cmd**。构建过程不启动安装器，不修改本机安装的应用。产物位于 `dist/`。参见[维护和发布指南](docs/RELEASING.md)。

## 许可证与致谢

本项目采用 [MIT 许可证](LICENSE)。感谢 [GitHub Desktop](https://github.com/desktop/desktop) 和 [Johnserf-Seed 的汉化项目](https://github.com/Johnserf-Seed/GitHub-Desktop-Chinese-Language-Pack)。原文和部分初始译文的来源及许可见[第三方声明](THIRD-PARTY-NOTICES.md)。
