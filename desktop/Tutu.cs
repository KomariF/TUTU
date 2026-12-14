using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("兔兔 · 天凤对局与复盘")]
[assembly: AssemblyProduct("兔兔")]
[assembly: AssemblyVersion("1.5.2.0")]

sealed partial class Tutu : Form {
    const string Title = "兔兔 · 天凤对局与复盘";
    const string Port = "43741";
    const string Origin = "http://127.0.0.1:" + Port + "/";
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TuTuTenhou", "Data");
    readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill, Visible = false };
    readonly Label status = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Text = "正在载入本地对局…" };
    Process server;
    ProcessStartInfo removal;
    bool closing, importing, dirtyNotes;
    static readonly string[] BoardPaths={
        "/tenhoulog/gradechanges.html","/tenhoulog/varity.html","/tenhoulog/querylog.html"
    };
    void OpenExternal(Uri uri){
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (Exception ex) { MessageBox.Show(this, ex.Message, Title); }
    }

    [STAThread]
    static void Main() {
        using (var single = new Mutex(false, @"Local\TuTuTenhou.100")) {
            bool acquired;
            try { acquired = single.WaitOne(0); }
            catch (AbandonedMutexException) { acquired = true; }
            if (!acquired) {
                MessageBox.Show("兔兔已经在运行，请切换到已打开的窗口。", Title);
                return;
            }
            try {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                ProcessStartInfo command;
                using (var form = new Tutu()){
                    Application.Run(form);
                    command=form.removal;
                }
                Removal.Launch(command);
            } finally { single.ReleaseMutex(); }
        }
    }

    Tutu() {
        Text = Title;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode = AutoScaleMode.Dpi;
        StartPosition = FormStartPosition.CenterScreen;
        var screen = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(1200, screen.Width), Math.Min(900, screen.Height));
        MinimumSize = new Size(420, 440);
        BackColor = Color.FromArgb(15,15,19);
        status.ForeColor=Color.Wheat;
        status.Font = new Font("Microsoft YaHei UI", 12);
        Controls.Add(status);
        Controls.Add(browser);
        Shown += Start;
        FormClosing += (s,e) => {
            if(dirtyNotes&&MessageBox.Show(this,"仍有未保存的牌谱笔记、收藏或书签。放弃更改并退出？",Title,
                MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){e.Cancel=true;return;}
            if(!ClosePlay()){e.Cancel=true;return;}
            closing=true;StopWatch();StopUpdates();StopServer();
        };
    }

    void RequestRemoval(){
        if(closing||!Enabled)return;
        if(dirtyNotes||importing||clearing||updating||playing!=null&& !playing.IsDisposed||
           playback!=null&&!playback.IsDisposed||spectator!=null&&!spectator.IsDisposed){
            MessageBox.Show(this,"请先保存笔记，关闭对局、回放和观战窗口，等待导入、更新或清理完成后再卸载。",Title);
            return;
        }
        var command=Removal.Choose(this);
        if(command==null)return;
        removal=command;
        Close();
        if(!closing)removal=null;
    }

    void StopServer() {
        if (server == null) return;
        try {
            if (!server.HasExited) {
                server.StandardInput.Close();
                if (!server.WaitForExit(1500)) server.Kill();
            }
        } catch (InvalidOperationException) { }
        server.Dispose();
        server = null;
    }

    async void Start(object sender, EventArgs args) {
        try {
            Directory.CreateDirectory(Path.Combine(home, "cache"));
            if (closing) return;
            string arguments = "\"" + Path.Combine(root, "server.mjs") + "\" --desktop";
            if (Array.IndexOf(Environment.GetCommandLineArgs(), "--offline") >= 0) arguments += " --offline";
            var config = new ProcessStartInfo(Path.Combine(root, "node.exe"), arguments) {
                WorkingDirectory = home, UseShellExecute = false, CreateNoWindow = true,
                RedirectStandardInput = true, RedirectStandardOutput = true
            };
            config.EnvironmentVariables["PORT"] = Port;
            config.EnvironmentVariables["TUTU_REPLAY_TOKEN"]=replayToken;
            config.EnvironmentVariables.Remove("NODE_OPTIONS");
            server = Process.Start(config);
            var ready = server.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(ready, Task.Delay(12000)) != ready || await ready != "READY")
                throw new Exception("本地查询服务启动失败。请确认端口 " + Port + " 未被占用。");
            if (closing) return;
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(home, "Profile"));
            if (closing) return;
            browser.Visible = true;
            status.Visible = false;
            await browser.EnsureCoreWebView2Async(env);
            if (closing) return;
            var web = browser.CoreWebView2;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.IsStatusBarEnabled = false;
            web.NavigationStarting += (s,e) => {
                if(e.Uri!=Origin)e.Cancel=true;
                else if(dirtyNotes&&MessageBox.Show(this,"仍有未保存的牌谱笔记、收藏或书签。放弃更改并刷新？",Title,
                    MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)e.Cancel=true;
                else dirtyNotes=false;
            };
            web.NewWindowRequested += (s,e) => {
                e.Handled = true;
                Uri uri;
                if (e.IsUserInitiated && Uri.TryCreate(e.Uri, UriKind.Absolute, out uri) &&
                    uri.Scheme=="https"&&uri.IsDefaultPort&&uri.UserInfo==""&&
                    (uri.Host=="tenhou.net"||(uri.Host=="nodocchi.moe"&&Array.IndexOf(BoardPaths,uri.AbsolutePath)>=0)||
                     (uri.Host=="github.com"&&(uri.AbsolutePath=="/KomariF/TUTU"||uri.AbsolutePath=="/KomariF/TUTU/issues/new"))))
                    OpenExternal(uri);
            };
            web.WebMessageReceived += (s,e) => {
                if (e.Source != Origin) return;
                if (e.WebMessageAsJson == "\"import-year\"" && !importing) SelectArchive();
                else if(e.WebMessageAsJson=="\"uninstall\"")BeginInvoke(new Action(RequestRemoval));
                else if(e.WebMessageAsJson=="\"notes-dirty\"")dirtyNotes=true;
                else if(e.WebMessageAsJson=="\"notes-clean\"")dirtyNotes=false;
                else if(!HandlePlay(e.WebMessageAsJson) && !HandleWatch(e.WebMessageAsJson)) HandleUpdate(e.WebMessageAsJson);
            };
            InitUpdates(); InitWatch(); InitCaption();
            web.Navigate(Origin);
            browser.Focus();
        } catch (Exception ex) {
            if (closing) return;
            string info = ex is WebView2RuntimeNotFoundException ?
                "请安装 Microsoft Edge WebView2 Runtime 后再启动兔兔。\nhttps://developer.microsoft.com/microsoft-edge/webview2/" : ex.Message;
            MessageBox.Show(this, info, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    async void SelectArchive() {
        using (var pick = new OpenFileDialog { Filter = "天凤年度归档 (*.zip)|*.zip", Title = "导入天凤年度日志" }) {
            if (pick.ShowDialog(this) != DialogResult.OK) return;
            importing = true;
            Text = "兔兔 · 正在导入年度日志…";
            try {
                string path = pick.FileName;
                int count = await Task.Run(() => Import(path));
                if (!closing) MessageBox.Show(this, "已新增 " + count + " 个日志文件。请重新查询玩家。", Title);
            } catch (Exception ex) {
                if (!closing) MessageBox.Show(this, "导入失败，已保留成功文件。\n" + ex.Message, Title);
            } finally { importing = false; if (!closing) Text = Title; }
        }
    }

    int Import(string file) {
        int count = 0;
        using (var archive = ZipFile.OpenRead(file)) {
            foreach (var entry in archive.Entries) {
                string name = entry.Name;
                if (entry.Length <= 0 || entry.Length > 50000000) continue;
                if (!Regex.IsMatch(name, @"^(scb[0-9]{8}([0-9]{2})?\.log|scc[0-9]{8}([0-9]{2})?\.html)(\.gz)?\z")) continue;
                bool raw = !name.EndsWith(".gz");
                string dest = Path.Combine(home, "cache", name + (raw ? ".gz" : ""));
                if (File.Exists(dest)) continue;
                string part = dest + ".import";
                try {
                    using (var source = entry.Open())
                    using (var output = File.Create(part)) {
                        if (raw) {
                            using (var gz = new GZipStream(output, CompressionMode.Compress)) source.CopyTo(gz);
                        } else source.CopyTo(output);
                    }
                    if (!raw) {
                        using (var gz = new GZipStream(File.OpenRead(part), CompressionMode.Decompress)) {
                            var chunk = new byte[65536];
                            int total = 0, size;
                            while ((size = gz.Read(chunk,0,chunk.Length)) > 0)
                                if ((total += size) > 50000000) throw new InvalidDataException(name);
                            if (total == 0) throw new InvalidDataException(name);
                        }
                    }
                    if (!File.Exists(dest)) { File.Move(part, dest); count++; }
                } finally { if (File.Exists(part)) File.Delete(part); }
            }
        }
        return count;
    }
}
