using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class UpdatePackage {
    public sealed class Asset {
        public string name {get;set;}
        public string browser_download_url {get;set;}
        public string digest {get;set;}
        public string state {get;set;}
        public long size {get;set;}
    }
    public sealed class Release {
        public string body {get;set;}
        public string tag_name {get;set;}
        public bool draft {get;set;}
        public bool prerelease {get;set;}
        public Asset[] assets {get;set;}
    }
    const string Repo = "KomariF/TUTU";
    const string Endpoint = "https://api.github.com/repos/"+Repo+"/releases/latest";
    internal readonly string Number, Url, Hash, Notes;
    internal readonly long Size;
    UpdatePackage(string number,Asset a,string body) {
        string text=(body??"").Trim();
        Notes=text.Length>4000?text.Substring(0,4000)+"…":text;
        Number=number;Url=a.browser_download_url;Hash=a.digest.Substring(7);Size=a.size;
    }
    internal static UpdatePackage Parse(string json,Version current) {
        var r=new JavaScriptSerializer().Deserialize<Release>(json);
        if(r==null||r.draft||r.prerelease||!Regex.IsMatch(r.tag_name??"",@"^v[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,5}\z"))
            throw new InvalidDataException();
        var v=new Version(r.tag_name.Substring(1));
        if(v<=new Version(current.Major,current.Minor,current.Build))return null;
        string name="TuTu-Setup-"+v+"-x64.exe";
        var a=(r.assets??new Asset[0]).SingleOrDefault(x=>x.name==name);
        if(a==null||a.state!="uploaded"||a.size<1||a.size>250000000||
           a.browser_download_url!="https://github.com/"+Repo+"/releases/download/"+r.tag_name+"/"+name||
           !Regex.IsMatch(a.digest??"",@"^sha256:[a-f0-9]{64}\z"))throw new InvalidDataException();
        return new UpdatePackage(v.ToString(),a,r.body);
    }

    // Follow only HTTPS redirects to GitHub's release asset hosts.
    static async Task<HttpResponseMessage> Get(HttpClient client,string url,CancellationToken ct) {
        for(int i=0;i<5;i++){
            var uri=new Uri(url);
            if(uri.Scheme!="https"||!uri.IsDefaultPort||uri.UserInfo!=""||
               !(new[]{"github.com","api.github.com","release-assets.githubusercontent.com","objects.githubusercontent.com","github-releases.githubusercontent.com"}).Contains(uri.Host))
                throw new InvalidDataException();
            var response=await client.GetAsync(uri,HttpCompletionOption.ResponseHeadersRead,ct).ConfigureAwait(false);
            if(response.StatusCode==HttpStatusCode.OK)return response;
            using(response){
                if((int)response.StatusCode<300||(int)response.StatusCode>=400||response.Headers.Location==null)
                    throw new HttpRequestException();
                url=new Uri(uri,response.Headers.Location).AbsoluteUri;
            }
        }
        throw new HttpRequestException();
    }
    internal static HttpClient Client() {
        var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false});
        client.DefaultRequestHeaders.UserAgent.ParseAdd("TuTuTenhou/1.8.1");
        return client;
    }
    internal static async Task<UpdatePackage> Latest(HttpClient client,Version current,CancellationToken ct) {
        using(var response=await Get(client,Endpoint,ct).ConfigureAwait(false))
        using(var input=await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
        using(var data=new MemoryStream()){
            byte[] buf=new byte[8192];int n;
            while((n=await input.ReadAsync(buf,0,buf.Length,ct).ConfigureAwait(false))>0){
                if(data.Length+n>1048576)throw new InvalidDataException();
                data.Write(buf,0,n);
            }
            return Parse(System.Text.Encoding.UTF8.GetString(data.ToArray()),current);
        }
    }
    internal void Verify(Stream file) {
        if(file.Length!=Size)throw new InvalidDataException();
        file.Position=0;
        using(var sha=SHA256.Create()){
            string actual=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","");
            if(!String.Equals(actual,Hash,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
        }
    }
    internal async Task Download(HttpClient client,string path,IProgress<int> progress,CancellationToken ct) {
        using(var response=await Get(client,Url,ct).ConfigureAwait(false))
        using(var input=await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
        using(var output=new FileStream(path,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None,65536,true)){
            byte[] buf=new byte[65536];int n,last=0;
            while((n=await input.ReadAsync(buf,0,buf.Length,ct).ConfigureAwait(false))>0){
                if(output.Position+n>Size)throw new InvalidDataException();
                await output.WriteAsync(buf,0,n,ct).ConfigureAwait(false);
                int percent=(int)(output.Position*100/Size);
                if(percent>last){progress.Report(percent);last=percent;}
            }
            Verify(output);
        }
    }
}

sealed partial class Tutu {
    readonly Version current=typeof(Tutu).Assembly.GetName().Version;
    readonly System.Windows.Forms.Timer updateTimer=new System.Windows.Forms.Timer {Interval=30*60*1000};
    readonly CancellationTokenSource stop=new CancellationTokenSource();
    readonly HttpClient client=UpdatePackage.Client();
    UpdatePackage release;
    string readyPath,stage="quiet",reason="";
    int percent;
    bool updating,showCheck;
    readonly bool offline=Environment.GetCommandLineArgs().Contains("--offline");
    string UpdatesDir {get{return Path.Combine(home,"Updates");}}
    void InitUpdates(){
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        if(offline)return;
        updateTimer.Tick+=(s,e)=>Check(false);
        updateTimer.Start();
        try{
            if(Directory.Exists(UpdatesDir))
                foreach(string f in Directory.GetFiles(UpdatesDir,"*.exe"))
                    if(Regex.IsMatch(Path.GetFileName(f),@"^Tutu-[0-9a-f]{32}\.exe$")&&File.GetLastWriteTimeUtc(f)<DateTime.UtcNow.AddHours(-1))
                        File.Delete(f);
        }catch(IOException){}catch(UnauthorizedAccessException){}
    }
    void StopUpdates(){updateTimer.Dispose();stop.Cancel();client.Dispose();}
    void Notify(string state,string detail="",bool focus=false){
        if(closing)return;
        stage=state;reason=detail;
        if(caption!=null)caption.SetState(state);
        var result=new {type="update",state,detail,focus,notes=release==null?"":release.Notes,current=current.ToString(3),version=release==null?"":release.Number,
            mb=release==null?0:Math.Round(release.Size/1000000.0,1),percent};
        browser.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(result));
    }
    void HandleUpdate(string command){
        switch(command){
          case "\"update-status\"": if(stage=="quiet")Check(false);else Notify(stage,reason);break;
          case "\"check-update\"": if(updating&&stage!="download"){showCheck=true;Notify("checking","",true);}
                else if(updating||readyPath!=null)Notify(stage,reason);
                else Check(true);
                break;
          case "\"download-update\"": if(!updating&&release!=null&&stage=="available")DownloadUpdate();break;
          case "\"apply-update\"":
                if(!updating&&readyPath!=null&&release!=null){
                    updating=true;
                    BeginInvoke(new Action(()=>{if(!closing)ApplyUpdate();updating=false;}));
                }
                break;
        }
    }
    async void Check(bool manual){
        if(offline){if(manual)Notify("failed","当前以离线模式启动，请正常启动兔兔后再检查。",true);return;}
        if(updating||readyPath!=null)return;
        updating=true;
        showCheck=manual;
        if(manual)Notify("checking","",true);
        try{
            using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(stop.Token)){
                timeout.CancelAfter(TimeSpan.FromSeconds(20));
                var next=await UpdatePackage.Latest(client,current,timeout.Token);
                if(closing)return;
                bool changed=next!=null&&(release==null||release.Hash!=next.Hash);
                release=next;
                if(next!=null&&(showCheck||changed||stage!="available"))Notify("available");
                else if(next==null&&(showCheck||stage=="available"))Notify(showCheck?"latest":"quiet");
            }
        }catch(Exception ex){
            if(showCheck&&!closing)Notify("failed",ex is InvalidDataException?"发布信息不完整或缺少校验值，已停止更新。":"暂时无法连接 GitHub，请稍后重试。");
        }finally{updating=false;}
    }
    async void DownloadUpdate(){
        updating=true;percent=0;Notify("download");
        string path=Path.Combine(UpdatesDir,"Tutu-"+Guid.NewGuid().ToString("N")+".exe");
        try{
            Directory.CreateDirectory(UpdatesDir);
            var progress=new Progress<int>(n=>{if(stage=="download"&&!closing){percent=n;Notify("download");}});
            using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(stop.Token)){
                timeout.CancelAfter(TimeSpan.FromMinutes(12));
                await release.Download(client,path,progress,timeout.Token);
            }
            if(closing)return;
            readyPath=path;Notify("ready");
        }catch(Exception ex){
            try{File.Delete(path);}catch(IOException){}catch(UnauthorizedAccessException){}
            if(!closing)Notify("failed",ex is InvalidDataException?"安装包校验失败，已停止更新。":"下载未完成，请检查网络和磁盘空间后重试。");
        }finally{updating=false;}
    }
    void ApplyUpdate(){
        if(dirtyNotes){Notify("ready");MessageBox.Show(this,"请先保存牌谱笔记，或离开牌谱库放弃更改。",Title);return;}
        if(playing!=null && !playing.IsDisposed){Notify("ready"); MessageBox.Show(this,"请先结束对局并关闭天凤窗口，再安装更新。",Title);return;}
        if(importing){Notify("ready");MessageBox.Show(this,"请等待年度日志导入完成。",Title);return;}
        try{
            using(var file=new FileStream(readyPath,FileMode.Open,FileAccess.Read,FileShare.Read)){
                release.Verify(file);
                Process.Start(new ProcessStartInfo(readyPath,"--apply-update "+Process.GetCurrentProcess().Id){
                    UseShellExecute=false,WorkingDirectory=UpdatesDir
                });
            }
            Close();
        }catch(Exception){readyPath=null;Notify("failed","未能验证或启动安装包，当前版本仍可使用。");}
    }
}
