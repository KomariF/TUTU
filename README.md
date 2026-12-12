# 兔兔 · 天凤对局查询

在本机按玩家 ID 查询天凤公开段位战日志，查看月度战绩、顺位走势与四麻、三麻升段进度。支持 Windows 桌面版和本地网页版。

## 运行网页版

在 Windows 上安装 Node.js 24，并确保能从命令行运行 `node` 和 `curl.exe`。双击 `start.cmd`，打开 [本地查询页](http://127.0.0.1:4174/)。首次运行会同步最近 43 天的公开日志，下载后重新查询即可。

也可以在项目根目录依次运行以下命令。

```powershell
node sync.mjs 43
node server.mjs
```

已有缓存时可以只启动服务。要补齐某个月份，请在「历史数据」里选择月份。要导入更早的记录，可将[天凤官方年度 ZIP](https://tenhou.net/sc/raw/) 拖到 `import-year.cmd` 上。

## 数据与 PT

- 对局时间采用日本时间。查询范围受本机日志覆盖情况限制。
- 公开日志没有玩家的当前 PT。软件按收录的对局估算，缺少早期记录时可点击「当前 PT」校准。筛选对局不会改变升段进度。
- 网页日志在 `cache/` 中。收藏和段位校准保存在当前浏览器中。
- 桌面版使用独立的数据目录 `%LOCALAPPDATA%\TuTuTenhou\Data`，不会自动继承浏览器里的收藏或校准记录。

## 构建 Windows x64 安装包

使用 Windows、PowerShell 7 和 .NET Framework 4.8。运行桌面程序需要 Microsoft Edge WebView2 Runtime。先完成日志同步，再将下列依赖放入 `desktop/build/`。

| 依赖 | 准备方式 |
| --- | --- |
| [Node.js 24.22.3 x64](https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip) | 保存为 `node.zip`，保留压缩包 |
| [Microsoft.Web.WebView2 1.0.4370.26](https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4370.26/microsoft.web.webview2.1.0.4370.26.nupkg) | 按 ZIP 解压到 `webview/`，该目录下应有 `lib/` |
| [WiX 3.14.1](https://api.nuget.org/v3-flatcontainer/wix/3.14.1/wix.3.14.1.nupkg) | 按 ZIP 解压到 `wix/`，该目录下应有 `tools/` |

在项目根目录运行 `pwsh -File ./desktop/Build.ps1`。脚本会把当前缓存中的公开日志及索引打包，生成 `dist/TuTu-1.0.0-x64.msi`。源码仓库不包含缓存、运行时和安装包。

## 目录

- `public/` 包含查询界面、PT 推算和牌谱检视。
- `server.mjs` 提供本机查询接口，`sync.mjs` 负责下载公开日志。
- `desktop/` 包含 Windows 窗口、WebView2 集成和 MSI 打包配置。
- `check.cjs` 与 `check-v2.cjs` 为早期 Playwright 测试，部分断言依赖特定月份的日志。
