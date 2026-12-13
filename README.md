# 兔兔 · 天凤对局查询

查询天凤玩家战绩和升段进度，观看公开对局，接收收藏玩家的开局提醒。

**[下载安装包 · Windows 10 / 11（64 位）](https://github.com/KomariF/TUTU/releases/download/v1.3.2/TuTu-Setup-1.3.2-x64.exe)**　v1.3.2　[版本说明](https://github.com/KomariF/TUTU/releases/tag/v1.3.2)

已安装 v1.2.0 或更高版本？打开兔兔，依次点击「检查更新」→「下载更新」→「安装并重启」。

## 首次安装

1. 双击下载的 `TuTu-Setup-1.3.2-x64.exe`。
2. 点击「立即安装」。想装到其他盘，先点「浏览」选择文件夹。
3. 点击「启动兔兔」，输入完整的天凤玩家 ID，点「查询」。

下次双击桌面的「兔兔」即可打开。安装包已内置 Node.js。首次启动请联网，兔兔会从天凤官方站点同步最近 43 天的日志。同步后可离线查询已缓存的对局。

> 安装包未签名，Windows 可能显示「未知发布者」。可在[发布页](https://github.com/KomariF/TUTU/releases/tag/v1.3.2)核对 SHA-256。如果提示缺少 WebView2，请安装 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。

## 对局日志 · v1.3.2

「顺位 / PT」显示每场段位战的顺位奖励或扣分，旁边的「得分」保留原始成绩。四麻上级半庄第一为 +60 PT，东风第一为 +40 PT。末位按赛前段位估算，标记为 ≈。段位不明时显示 — PT，点开对局可选段位试算，不会修改校准记录。升降段重置和级位保底可能影响实际余额。详见[天凤段级位规则](https://tenhou.net/man/)。

## 刷新战绩与更新软件

- **刷新战绩**　在「对局日志」标题旁点「刷新」，兔兔会同步近期日志并重新查询当前玩家，保留筛选条件和排序。天凤日志列表至少间隔 20 分钟才会重新获取，刚结束的对局可能稍后才出现。
- **升级旧版**　使用 v1.1.1 或更早版本时，请先退出兔兔，手动运行一次上方的 v1.3.2 安装包，沿用原安装目录。
- **检查更新**　桌面版启动时及运行期间每 30 分钟检查一次 GitHub 正式版，也可点击「检查更新」。看到提示后点「下载更新」，校验通过后点「安装并重启」。兔兔会自行下载完整安装包，保留本地战绩和设置。

## 查询历史与观战

**查询历史**　点击搜索框下方的玩家 ID 即可再次查询。最近查到战绩的 6 个玩家仅保存在本机，重复查询会置顶。点击「清空」并确认即可移除记录，不影响收藏、战绩或 PT 校准。

- 在「观战大厅」输入完整 ID，查找公开特上、凤凰桌。搜索不受人数、局制、桌级和段位筛选限制。没有匹配只说明列表未收录，不能判断玩家是否在线。
- 选择视角并点击「观战」。桌面版使用单独的天凤 WebView2 窗口，网页版在新标签页打开。按天凤提示点击 OK，若显示开始时间请等候。画面约延迟五分钟，换视角时会重新加载。点击「查战绩」可回到主窗口查看所选玩家。
- 收藏名单与战绩页共用。打开「提醒设置」开启收藏玩家开局通知，首次加载不会集中提醒。桌面版支持 Windows 通知、麻将提示音和测试提醒。开启「最小化到系统托盘」后用最小化按钮隐藏，双击托盘图标恢复，关闭主窗口即退出。
- 列表由第三方 Nodocchi 提供，仅在查看大厅或打开提醒时约每 45 秒自动检查，短时间重复请求复用缓存。查询和收藏匹配在本机进行。数据源失效时停止新提醒，列表标注状态未知。历史战绩仍可单独使用。

## 使用提示

- **补齐对局**　打开「历史数据」，按月同步或导入[天凤年度 ZIP](https://tenhou.net/sc/raw/)。对局按日本时间显示。
- **校准 PT**　公开日志不含当前 PT。若早期记录不全，点击「当前 PT」填写天凤大厅中的实际数值。
- **本地数据**　桌面版将日志保存在 `%LOCALAPPDATA%\TuTuTenhou\Data`，查询历史、收藏等设置保存在 `%LOCALAPPDATA%\TuTuTenhou\Profile`，与安装路径分开。网页版的收藏和校准记录保存在浏览器中，两者不会自动同步。

<details>
<summary>开发者说明 · 运行网页版和构建安装包</summary>

## 运行网页版

在 Windows 上安装 Node.js 24，并确保能从命令行运行 `node` 和 `curl.exe`。双击 `start.cmd`，打开 [本地查询页](http://127.0.0.1:4174/)。首次运行会同步最近 43 天的公开日志，下载后重新查询即可。

也可以在项目根目录依次运行以下命令。

```powershell
node sync.mjs 43
node server.mjs
```

已有缓存时可以只启动服务。要补齐某个月份，请在「历史数据」里选择月份。要导入更早的记录，可将[天凤官方年度 ZIP](https://tenhou.net/sc/raw/) 拖到 `import-year.cmd` 上。

## 构建 Windows x64 安装包

使用 Windows、PowerShell 7 和 .NET Framework 4.8。运行桌面程序需要 Microsoft Edge WebView2 Runtime。将下列依赖放入 `desktop/build/`。

| 依赖 | 准备方式 |
| --- | --- |
| [Node.js 24.22.3 x64](https://nodejs.org/dist/v24.22.3/node-v24.22.3-win-x64.zip) | 保存为 `node.zip`，保留压缩包 |
| [Microsoft.Web.WebView2 1.0.4370.26](https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4370.26/microsoft.web.webview2.1.0.4370.26.nupkg) | 按 ZIP 解压到 `webview/`，该目录下应有 `lib/` |
| [WiX 3.14.1](https://api.nuget.org/v3-flatcontainer/wix/3.14.1/wix.3.14.1.nupkg) | 按 ZIP 解压到 `wix/`，该目录下应有 `tools/` |

如需自定义安装封面，可将自己有权使用的 PNG 插画放在 `desktop/build/hero.png`，推荐使用 16∶9 横图。然后在项目根目录运行 `pwsh -File ./desktop/Build.ps1`。脚本会生成 `dist/TuTu-Setup-1.3.2-x64.exe`。构建不读取本机对局缓存，安装包不附带天凤日志或牌谱索引。安装向导支持手动填写路径，也可浏览并选择上级目录。自定义路径只影响程序文件，日志、收藏和段位校准保存在用户数据目录中。

## 验证观战与查询历史

开发验证可运行 `node check-watch.cjs`（依赖 Playwright 与 Edge）。构建后用 `pwsh -File desktop/Test-Watch.ps1` 在隔离目录测试联网观战。测试会打开公开对局并保存画面到本地构建目录，不安装软件。

## 发布桌面更新

在项目根目录运行 `pwsh -File ./desktop/Test-Update.ps1`，测试版本比较、下载来源和文件校验。正式发布前同步修改应用、安装器与构建脚本的版本号。将 GitHub 最新正式版标记为 `vX.Y.Z`，附上 `TuTu-Setup-X.Y.Z-x64.exe`。更新器只接受本仓库匹配版本的安装包，并按 GitHub 提供的文件大小和 SHA-256 校验。发布后可在 `desktop/` 下运行 `./build/UpdateTest.exe --live` 测试下载与校验，该命令不会安装。

## 目录

- `public/` 包含查询界面、PT 推算和牌谱检视。
- `server.mjs` 提供本机查询接口，`sync.mjs` 负责下载公开日志。
- `desktop/` 包含 Windows 窗口、WebView2 集成和 MSI 打包配置。
- `check.cjs` 与 `check-v2.cjs` 为早期 Playwright 测试，部分断言依赖特定月份的日志。

</details>

## 开源许可

兔兔的原创代码和文档采用 [MIT 许可证](LICENSE)。你可以使用、修改和分发代码，请保留版权和许可声明。

- **数据**　兔兔是非官方的本地查询工具。天凤日志、牌谱及其索引不属于 MIT 授权范围。请遵守[天凤官方使用说明](https://tenhou.net/sc/raw/)，不要再分发牌谱文件或索引。
- **素材和依赖**　头像及安装封面插画的权利归原作者所有，不随代码授予使用权。自行发布时请使用已获授权的素材。Node.js、WebView2 和 WiX 分别适用各自的许可证。
