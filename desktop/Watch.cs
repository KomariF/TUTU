using System;
using System.IO;
using System.Drawing;
using System.Linq;
using System.Media;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed partial class Tutu {
    readonly Timer watchTimer=new Timer { Interval=45000 };
    readonly NotifyIcon trayIcon=new NotifyIcon();
    readonly SoundPlayer tiles=new SoundPlayer();
    bool toTray, watchAlerts, lastWasTest;
    Spectator spectator;

    class WatchMessage {
        public string type {get;set;}
        public string id {get;set;}
        public string[] names {get;set;}
        public int seat {get;set;}
        public bool sound {get;set;}
        public bool tray {get;set;}
        public bool alerts {get;set;}
        public string text {get;set;}
    }
    void WatchPost(object value){
        if(!closing && browser.CoreWebView2!=null && browser.CoreWebView2.Source==Origin)
            browser.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(value));
    }
    void InitWatch(){
        watchTimer.Tick+=(s,e)=>WatchPost(new {type="watch-tick"});
        watchTimer.Start();
        trayIcon.Icon=Icon;
        trayIcon.Text="兔兔 · 天凤对局与复盘";
        trayIcon.ContextMenuStrip=new ContextMenuStrip();
        trayIcon.ContextMenuStrip.Items.Add("打开兔兔",null,(s,e)=>RestoreApp());
        trayIcon.ContextMenuStrip.Items.Add("退出兔兔",null,(s,e)=>Close());
        trayIcon.DoubleClick+=(s,e)=>RestoreApp();
        trayIcon.BalloonTipClicked+=(s,e)=>{
            RestoreApp();
            if(!lastWasTest)WatchPost(new {type="watch-open"});
        };
        trayIcon.BalloonTipClosed+=(s,e)=>trayIcon.Visible=toTray||watchAlerts;
        Resize+=(s,e)=>{if(toTray && WindowState==FormWindowState.Minimized)Hide();};
        tiles.Stream=TileSound();
    }
    void RestoreApp(){
        Show();
        if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
        Activate();
    }
    void StopWatch(){
        watchTimer.Dispose();
        if(spectator!=null&&!spectator.IsDisposed)spectator.Close();
        trayIcon.Visible=false;
        if(trayIcon.ContextMenuStrip!=null)trayIcon.ContextMenuStrip.Dispose();
        trayIcon.Dispose();
        tiles.Dispose();
    }
    bool HandleWatch(string json){
        if(!json.StartsWith("{")||json.Length>4096)return false;
        WatchMessage m;
        try{m=new JavaScriptSerializer().Deserialize<WatchMessage>(json);}
        catch(Exception){return true;}
        if(m==null)return true;
        switch(m.type){
        case "watch-preferences":
            toTray=m.tray;
            watchAlerts=m.alerts;
            trayIcon.Visible=toTray||watchAlerts;
            if(!toTray&&!Visible)RestoreApp();
            break;
        case "watch-test":
        case "watch-alert":
            lastWasTest=m.type=="watch-test";
            if(!lastWasTest&&(!watchAlerts||String.IsNullOrWhiteSpace(m.text)||m.text.Length>180))break;
            trayIcon.Visible=true;
            trayIcon.ShowBalloonTip(8000,lastWasTest?"兔兔 · 测试提醒":"兔兔 · 收藏玩家开局",
                lastWasTest?"提醒功能正常，点击返回兔兔。":m.text+"。点击查看。",ToolTipIcon.Info);
            if(m.sound)try{tiles.Play();}catch(Exception){}
            break;
        case "spectate":
            if(offline||m.id==null||!Regex.IsMatch(m.id,@"\A[a-fA-F0-9]{8}\z")||
               m.names==null||m.names.Length<3||m.names.Length>4||m.seat<0||m.seat>=m.names.Length||
               m.names.Any(n=>String.IsNullOrEmpty(n)||n.Length>64))break;
            if(spectator==null||spectator.IsDisposed){
                spectator=new Spectator(Path.Combine(home,"WatchProfile"),Icon,id=>{
                    RestoreApp();
                    if(id==null)WatchPost(new {type="watch-lobby"});
                    else WatchPost(new {type="watch-player",id});
                });
                spectator.Show();
            }
            spectator.Open(m.id,m.names,m.seat);
            break;
        default:return false;
        }
        return true;
    }
    // Two short damped impacts. No audio files or device volume changes.
    static Stream TileSound(){
        const int rate=22050,count=6000;
        var stream=new MemoryStream();
        var writer=new BinaryWriter(stream);
        writer.Write(0x46464952);writer.Write(36+count*2);writer.Write(0x45564157);
        writer.Write(0x20746d66);writer.Write(16);writer.Write((short)1);writer.Write((short)1);
        writer.Write(rate);writer.Write(rate*2);writer.Write((short)2);writer.Write((short)16);
        writer.Write(0x61746164);writer.Write(count*2);
        var noise=new Random(41);
        for(int i=0;i<count;i++){
            double t=(i<1700?i:i-1700)/(double)rate;
            double phase=2*Math.PI*t*(i<1700?1270:1580);
            double wave=Math.Sin(phase)+.6*Math.Sin(phase*2.34)+.42*(noise.NextDouble()-.5);
            writer.Write((short)(wave*Math.Exp(-82*t)*7900));
        }
        writer.Flush();stream.Position=0;return stream;
    }
}

// The official player is top-level content in its own profile. No updater or local origin bridge.
sealed class Spectator : Form {
    readonly WebView2 player=new WebView2 {Dock=DockStyle.Fill};
    readonly ToolStrip menu=new ToolStrip {GripStyle=ToolStripGripStyle.Hidden};
    readonly ToolStripComboBox seats=new ToolStripComboBox {DropDownStyle=ComboBoxStyle.DropDownList,AutoSize=false,Width=120};
    readonly Label note=new Label {Dock=DockStyle.Bottom,Height=31,TextAlign=ContentAlignment.MiddleCenter};
    readonly string folder;
    string game;
    int generation;
    bool changing;
    public Spectator(string path,Icon icon,Action<string> inspect){
        folder=path;Icon=icon;Size=new Size(1030,820);MinimumSize=new Size(420,440);
        StartPosition=FormStartPosition.CenterScreen;AutoScaleMode=AutoScaleMode.Dpi;
        menu.Padding=new Padding(8,6,8,6);
        menu.Items.Add("观战视角");menu.Items.Add(seats);
        seats.SelectedIndexChanged+=(s,e)=>{if(!changing&&seats.SelectedIndex>=0)LoadGame();};
        menu.Items.Add("查战绩",null,(s,e)=>{if(seats.SelectedItem!=null)inspect((string)seats.SelectedItem);});
        menu.Items.Add("重新连接",null,(s,e)=>LoadGame());
        menu.Items.Add("返回大厅",null,(s,e)=>{inspect(null);Close();});
        menu.Dock=DockStyle.Top;
        Controls.Add(player);Controls.Add(note);Controls.Add(menu);
    }
    public void Open(string id,string[] names,int seat){
        changing=true;game=id;seats.Items.Clear();seats.Items.AddRange(names);seats.SelectedIndex=seat;changing=false;
        if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
        Activate();LoadGame();
    }
    System.Threading.Tasks.Task ready;
    async System.Threading.Tasks.Task Init(){
        var env=await CoreWebView2Environment.CreateAsync(null,folder);
        if(IsDisposed)return;
        await player.EnsureCoreWebView2Async(env);
        if(IsDisposed)return;
        var web=player.CoreWebView2;
        web.Settings.IsWebMessageEnabled=false;
        web.Settings.AreHostObjectsAllowed=false;
        web.NavigationStarting+=(s,e)=>{
            Uri u;
            if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out u)||u.Scheme!="https"||u.Host!="tenhou.net"||!u.IsDefaultPort)e.Cancel=true;
        };
        web.NewWindowRequested+=(s,e)=>e.Handled=true;
        web.DownloadStarting+=(s,e)=>e.Cancel=true;
        web.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
        web.NavigationCompleted+=(s,e)=>{
            note.Text=e.IsSuccess?"天凤观战 · 点击 OK 进入。若显示开始时间，请等候。画面延迟约 5 分钟。":"无法连接天凤，请重新连接或返回大厅。";
        };
    }
    async void LoadGame(){
        int request=++generation;
        Text="兔兔 · 观战 · "+seats.SelectedItem;
        note.Text="正在连接天凤…";
        try{
            if(ready==null||ready.IsFaulted)ready=Init();
            await ready;
            if(IsDisposed||request!=generation)return;
            player.CoreWebView2.Navigate("https://tenhou.net/3/?wg="+game+"&tw="+seats.SelectedIndex);
            player.Focus();
        }catch(Exception){if(!IsDisposed)note.Text="无法加载观战窗口，请重新连接。";}
    }
}
