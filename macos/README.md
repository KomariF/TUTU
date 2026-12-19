# 兔兔 macOS 测试版

基于 v1.8.1。目标为 macOS 13 及以上。通过苹果菜单「关于本机」查看芯片，Apple M 系列用 arm64，Intel 用 x64。

## 安装与使用

**[Apple 芯片 · arm64](https://github.com/KomariF/TUTU/releases/download/v1.8.1-macos-preview.1/TuTu-1.8.1-macOS-preview-arm64.dmg)**　**[Intel · x64](https://github.com/KomariF/TUTU/releases/download/v1.8.1-macos-preview.1/TuTu-1.8.1-macOS-preview-x64.dmg)**　[更新说明与校验文件](https://github.com/KomariF/TUTU/releases/tag/v1.8.1-macos-preview.1)

1. 点左上角  →「关于本机」。显示 Apple M 系列芯片选 **arm64**，显示 Intel 处理器选 **x64**。请下载对应的 `.dmg` 文件，目标系统为 macOS 13 及以上。
2. 双击 DMG，把 **TuTu.app** 拖到 **Applications（应用程序）**，复制完成后推出磁盘映像。从「应用程序」打开 TuTu。
3. 测试版未使用 Apple Developer ID 签名，也未公证。如果系统提示无法验证开发者，请先取消。仅在确认下载自本仓库、信任文件且校验一致时，进入「系统设置 → 隐私与安全性」，在「安全性」下找到 TuTu，点「仍要打开」，按提示验证并确认打开。[Apple 官方说明](https://support.apple.com/zh-cn/102445)
4. 首次启动请联网同步战绩。在「我的」设置天凤公开昵称，引继码只在天凤官方页面输入。

**校验方法**　打开「终端」，输入 `shasum -a 256 `（末尾留一个空格），把下载的 DMG 拖进终端后回车。对照发布页同名 `.sha256` 文件中的第一串字符。若校验不符、系统提示文件已损坏或含恶意软件，请停止安装。无需关闭系统安全保护。

- 首次启动需要联网同步天凤公开战绩。在「我的」设置公开昵称，进入天凤后仅在天凤官方页面输入引继码。
- 按 ⌘1 返回兔兔，⌘2 打开同桌战绩。仅在允许的场景或赛后使用查询。用 ⌘Q 退出。
- 天凤登录按本机档案隔离。临时对局使用内存会话，不自动归档。回放、观战和 Miai 分别使用独立会话。
- 在牌谱库的「备份与恢复」导入 Windows 版导出的 JSON。备份不包含登录状态。两台电脑的数据不会自动同步。
- 在兔兔菜单中打开本地数据文件夹或查看 GitHub 发布记录。当前仅支持手动更换 Mac 应用，没有接入 Windows 自动更新、托盘和卸载器。
- 移除程序前先退出。将 TuTu.app 移到废纸篓会保留个人资料。如需连同个人数据一起删除，先备份笔记、牌谱和引继码，再单独移除 `~/Library/Application Support/TuTuTenhou`。其中包含登录状态、桌布、牌谱及缓存。

## 构建

在仓库根目录使用 Node.js 24、Python 3.11+ 和 Pillow。执行 `python3 macos/package.py` 构建两个 ZIP，或追加 `arm64`、`x64` 仅构建目标架构。脚本校验固定版本的 Electron 下载、ZIP 完整性、架构、权限、软链接和运行文件。只分发 dist 下的成品包。打包过程从 Windows 源文件提取共用的天凤与 Miai 适配脚本。

在 Mac 上安装 Playwright 后运行 `bash macos/make-dmg.sh`。脚本只构建本机架构，执行本地临时签名和隔离测试，再生成并检查 DMG。临时签名不能替代发行签名和公证。

在 main 分支修改 macos 目录或对应工作流时，可在提交信息中加上 `[mac-preview]` 触发两种架构的测试。普通提交不会触发这项测试。

也可手动运行仓库的 macOS preview 工作流，分别在 [GitHub 托管的两种 Mac 环境](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)上测试。工作流不会创建 Release。测试使用临时数据目录、离线服务和模拟的天凤页面，不向外派遣 AI。

## 正式发布前真机检查

1. 分别在两种芯片的 Mac 启动应用，检查首次同步、战绩查询、年度 ZIP 导入与保存备份。
2. 用测试昵称登录天凤，完整退出重开，检查档案、登录、临时模式与清除功能。
3. 测试普通大厅和个室的桌布、牌背与语音加载，切换尺寸并完成两场，检查轮换、自动补全和个室分类。
4. 验证 Miai 复盘、派遣、用户验证、观战通知与回放。检查关闭窗口时的笔记和对局提醒。
5. 对发行包完成 Developer ID 签名、公证和干净系统上的安装验证后再正式发布。
