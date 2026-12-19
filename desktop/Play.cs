using System;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using System.Drawing;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed partial class Tutu {
    PlayWindow playing, playback;
    bool clearing;
    readonly string replayToken=Guid.NewGuid().ToString("N");
    class PlayRequest {
        public string type {get;set;}
        public string owner {get;set;}
        public string profile {get;set;}
        public bool temporary {get;set;}
        public bool previous {get;set;}
        public GameLook.Snapshot look {get;set;}
        public string query {get;set;}
        public string room {get;set;}
        public int players {get;set;}
        public int count {get;set;}
        public string model {get;set;}
        public int speed {get;set;}
        public bool east {get;set;}
    }
    bool ClosePlay(){
        if(playing!=null && !playing.IsDisposed){
            playing.ClosingApp=true;
            playing.Close();
            if(playing!=null&&!playing.IsDisposed)return false;
        }
        if(playback!=null)playback.Close();
        return true;
    }
    void ReportSession(){
        WatchPost(new {type="play-session",active=playing!=null&&!playing.IsDisposed});
    }
    void PlayInfo(string text){WatchPost(new {type="play-status",text});}
    void Replay(string query){
        if(query==null|| !Regex.IsMatch(query,@"\Alog=[0-9a-zA-Z-]{10,80}(&tw=[0-3])?(&ts=[0-9]{1,2})?(&tj=[0-9]{1,3})?\z"))return;
        if(playback!=null)playback.Close();
        playback=new PlayWindow(this,Path.Combine(home,"ReplayProfile"),true,"https://tenhou.net/5/?"+query);
        playback.Show();
    }
    Form miaiWindow;
    // Miai opens review branches with window.open(..., '_blank', 'noopener').
    // Use an independent view in the same profile, without exposing a native bridge.
    void ConfigureMiai(Form owner,CoreWebView2 web){
        web.Settings.AreHostObjectsAllowed=false;web.Settings.IsWebMessageEnabled=false;
        web.NavigationStarting+=(s,e)=>e.Cancel=!e.Uri.StartsWith("https://riichi.miai.moe/",StringComparison.Ordinal);
        web.NewWindowRequested+=(s,e)=>{
            e.Handled=true;
            string url=e.Uri;
            if(!e.IsUserInitiated||!Regex.IsMatch(url??"",@"\Ahttps://riichi\.miai\.moe/r/[^/?#]+/(simulate|take-over)/[0-9]+/[^/?#]+(?:[?#].*)?\z"))return;
            owner.BeginInvoke(new Action(()=>OpenBranch(owner,web,url)));
        };
    }
    async void OpenBranch(Form owner,CoreWebView2 parent,string url){
        if(owner.IsDisposed)return;
        var child=new Form{Text=url.Contains("/simulate/")?"兔兔 · Miai 推演":"兔兔 · Miai 接手",Width=1120,Height=820,StartPosition=FormStartPosition.CenterScreen};
        var view=new WebView2{Dock=DockStyle.Fill};
        child.Controls.Add(view);
        try{
            child.Show(owner);
            await view.EnsureCoreWebView2Async(parent.Environment);
            if(child.IsDisposed)return;
            var web=view.CoreWebView2;
            ConfigureMiai(child,web);
            web.NavigationCompleted+=(s,e)=>{
                if(!e.IsSuccess&&!child.IsDisposed&&e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)
                    child.Text="兔兔 · Miai 加载失败，请检查网络并按 Ctrl+R 重试";
            };
            web.Navigate(url);
        }catch{
            child.Dispose();
            if(!owner.IsDisposed)MessageBox.Show(owner,"无法打开 Miai 分支窗口，请重新打开复盘。","兔兔");
        }
    }
    Form dispatchWindow;
    void DispatchInfo(string text,bool busy){
        WatchPost(new {type="dispatch-status",text,busy});
    }
    void ShowDispatch(){
        if(dispatchWindow==null||dispatchWindow.IsDisposed){DispatchInfo("没有正在进行的派遣。",false);return;}
        dispatchWindow.Opacity=1;dispatchWindow.ShowInTaskbar=true;
        dispatchWindow.Show();dispatchWindow.WindowState=FormWindowState.Normal;dispatchWindow.Activate();
    }
    async void TrackDispatch(Form form,CoreWebView2 web,string room){
        string last=null;
        try{
            while(!form.IsDisposed){
                await Task.Delay(1300);
                if(form.IsDisposed)return;
                string state=await web.ExecuteScriptAsync(@"(()=>{
                 const field=document.querySelector('input[placeholder=""1234""]')
                 const b=field?.closest('.home-block')?.querySelector('button.primary-button')
                 if(!b||!b.disabled)return ''
                 return b.textContent.trim().slice(0,48)
                })()");
                if(form.IsDisposed)return;
                var label=new JavaScriptSerializer().Deserialize<string>(state);
                if(String.IsNullOrEmpty(label))break;
                if(label!=last)DispatchInfo("L"+room+" · "+label,true);
                last=label;
            }
        }catch{}
        if(!form.IsDisposed){
            DispatchInfo("L"+room+" · 请查看官方结果或完成验证，不会自动重试。",true);
            ShowDispatch();
        }
    }
    async void OpenMiai(PlayRequest req){
        if(offline){DispatchInfo("离线模式无法派遣。",false);MessageBox.Show(this,"Miai 在线服务需要联网。",Title);return;}
        if(req.players!=3&&req.players!=4)return;
        bool review=req.query!=null;
        if(review){
            if(!Regex.IsMatch(req.query,@"\Alog=[0-9a-zA-Z-]{10,80}(&tw=[0-3])?\z"))return;
        }else if(!Regex.IsMatch(req.room??"",@"\A[1-7][0-9]{3}\z")||req.count<1||req.count>=req.players||req.speed<0||req.speed>2||!Regex.IsMatch(req.model??"",@"\A[ABC]\z"))return;
        if(!review&&dispatchWindow!=null&&!dispatchWindow.IsDisposed){ShowDispatch();return;}
        if(review&&miaiWindow!=null&&!miaiWindow.IsDisposed){
            miaiWindow.WindowState=FormWindowState.Normal;miaiWindow.Activate();
            MessageBox.Show(miaiWindow,"已有 Miai 页面，请先完成操作并关闭该窗口，再打开新的请求。","兔兔");return;
        }
        string value=review?"https://tenhou.net/5/?"+req.query:req.room;
        string hint=review?"牌谱复盘 · 读取链接后请核对视角，再选择模型":"L"+req.room+" · "+req.players+"人"+(req.east?"东风":"半庄")+" · "+req.count+" 个 AI · Miai 派遣";
        var form=new Form{Text="兔兔 · Miai Mahjong by nanomena",Width=1120,Height=820,StartPosition=FormStartPosition.CenterScreen};
        if(review)miaiWindow=form;
        else{
            dispatchWindow=form;
            form.Opacity=0;form.ShowInTaskbar=false;
            form.FormClosed+=(s,e)=>{dispatchWindow=null;DispatchInfo("派遣窗口已关闭。已提交的派遣不会自动撤销。",false);};
        }
        var panel=new ToolStrip{GripStyle=ToolStripGripStyle.Hidden};
        var note=new ToolStripLabel("正在连接 Miai…");
        panel.Items.Add(new ToolStripLabel(hint));
        panel.Items.Add(new ToolStripButton(review?"复制链接":"复制房号",null,(s,e)=>{try{Clipboard.SetText(value);note.Text="已复制";}catch{note.Text="复制失败";}}));
        panel.Items.Add(note);
        var view=new WebView2{Dock=DockStyle.Fill};
        form.Controls.Add(view);form.Controls.Add(panel);form.Show(this);if(!review)form.Hide();
        try{
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(home,"MiaiProfile"));
            if(form.IsDisposed)return;
            await view.EnsureCoreWebView2Async(env);
            if(form.IsDisposed)return;
            var web=view.CoreWebView2;
            ConfigureMiai(form,web);
            var payload=new JavaScriptSerializer().Serialize(new {review,value,req.players,req.count,req.east,req.model,req.speed});
            const string fill=@"(p=>{
 if(location.origin!=='https://riichi.miai.moe'||!['/','/play'].includes(location.pathname))return false
 function pick(buttons,i,size){
  if(buttons.length!==size||buttons[i]?.disabled)return false
  if(buttons[i].getAttribute('aria-pressed')==='true')return true
  if(buttons[i].getAttribute('aria-pressed')==='false')buttons[i].click()
  return false
 }
 if(!pick(document.querySelectorAll('.player-switch button'),4-p.players,2))return false
 if(!pick(document.querySelectorAll('.home-tabs button'),p.review?0:1,2))return false
 const field=document.querySelector(p.review?'textarea':'input[placeholder=""1234""]')
 if(!field||!field.offsetWidth||field.disabled)return false
 if(!p.review){
  const groups=field.closest('section')?.querySelectorAll('.choices')
  if(!groups||groups.length!==3)return false
  if(!pick(groups[0].querySelectorAll('button'),p.east?1:2,3))return false
  if(groups[1].textContent.trim()!==(p.players===4?'123':'12'))return false
  if(!pick(groups[1].querySelectorAll('button'),p.count-1,p.players-1))return false
  if(!pick(groups[2].querySelectorAll('button'),p.speed,3))return false
  const model=Array.from(field.closest('section').querySelectorAll('button.model-pair')).find(b=>b.textContent.trim().startsWith('Miai '+p.model))
  if(!model||!pick([model],0,1))return false
 }
 if(field.value!==p.value){
  if(field.value)return false
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value').set.call(field,p.value)
  field.dispatchEvent(new Event('input',{bubbles:true}))
  return false
 }
 field.scrollIntoView({block:'center'})
 if(!p.review){
  const send=field.closest('.home-block')?.querySelector('button.primary-button')
  if(!send||send.disabled||!['派遣','Send'].includes(send.textContent.trim()))return false
  send.click()
 }
 return true
})";
            web.Navigate("https://riichi.miai.moe/");
            for(int n=0;n<45;n++){
                await Task.Delay(350);
                if(form.IsDisposed)return;
                if(await web.ExecuteScriptAsync(fill+"("+payload+")")=="true"){
                    if(form.IsDisposed)return;
                    if(review)note.Text="已预填 · 尚未提交";
                    else{
                        note.Text="已请求派遣，请勿重复提交";
                        DispatchInfo("L"+req.room+" · 已点击派遣，等待官方响应",true);
                        TrackDispatch(form,web,req.room);
                    }
                    return;
                }
            }
            if(!form.IsDisposed)note.Text="未能预填，请复制后手动填写或检查网络";
        }catch{if(!form.IsDisposed)note.Text="加载失败，请检查网络并重新打开";}
        if(!review&&!form.IsDisposed){DispatchInfo("自动派遣未确认，请检查官方页面。",true);ShowDispatch();}
    }
    bool HandlePlay(string json){
        if(!json.StartsWith("{"))return false;
        PlayRequest req;
        try{req=new JavaScriptSerializer().Deserialize<PlayRequest>(json);}catch{return false;}
        if(req.type=="dispatch-focus"){ShowDispatch();return true;}
        if(req.type=="miai"){OpenMiai(req);return true;}
        if(req.type=="look-frame"){
            if(playing!=null&&!playing.IsDisposed&&Path.GetFileName(playing.Folder)==req.profile)playing.UpdateTable(req.look);
            return true;
        }
        if(req.type=="play-state"){ReportSession();return true;}
        if(req.type=="room-saved"){
            if(playing!=null&&!playing.IsDisposed)playing.RoomSaved(req.owner);
            return true;
        }
        if(req.type=="play-focus"){
            if(playing!=null&&!playing.IsDisposed){
                if(playing.WindowState==FormWindowState.Minimized)playing.WindowState=FormWindowState.Normal;
                playing.Activate();
            }
            ReportSession();return true;
        }
        if(req.type=="play-stop"){if(playing!=null&&!playing.IsDisposed)playing.Pause();return true;}
        if(req.type!="play-open"&&req.type!="play-clear"&&req.type!="play-replay")return false;
        if(req.type=="play-replay"){
            if(!offline)Replay(req.query);else MessageBox.Show(this,"天凤回放需要联网。",Title);
            return true;
        }
        if(!Regex.IsMatch(req.profile??"",@"\A[0-9a-f-]{36}\z"))return true;
        if(req.owner!=null && (req.owner.Length>40 || Regex.IsMatch(req.owner,@"^(NoName$|ID[0-9a-z]{8}-)|[\x00-\x1f]",RegexOptions.IgnoreCase)))return true;
        if(req.room!=null&&!Regex.IsMatch(req.room,@"\A[1-7][0-9]{3}\z"))return true;
        if(clearing){PlayInfo("正在清除资料，请稍候。");return true;}
        string folder=Path.Combine(home,"GameProfiles",req.profile);
        if(playing!=null && !playing.IsDisposed){
            if(req.room!=null&&playing.Lobby!=req.room){
                PlayInfo("天凤已打开。请先结束并关闭原窗口，再进入 L"+req.room+"，以免中断当前对局。");return true;
            }
            if(req.previous || req.type=="play-clear" || folder!=playing.Folder || req.temporary!=playing.Temporary){
                PlayInfo("请先结束并关闭原来的对局窗口，再切换登录方式、玩家或清除资料。");return true;
            }
            if(playing.WindowState==FormWindowState.Minimized)playing.WindowState=FormWindowState.Normal;
            playing.Resume(req.owner);playing.Activate();return true;
        }
        if(req.type=="play-clear"){ClearGame(folder);return true;}
        if(offline){PlayInfo("当前为离线模式，进入大厅需要联网。");return true;}
        GameLook look=null;
        if(!req.temporary&&req.look!=null){
            try{look=new GameLook(req.look);}
            catch{PlayInfo("外观配置无效，请到「我的」重新应用或恢复天凤原设置。");return true;}
        }
        playing=new PlayWindow(this,folder,req.temporary,null,req.owner,look,req.room);
        if(req.previous)playing.Text="兔兔 · 默认档案 · 补收 "+req.owner+" 的牌谱";
        playing.FormClosed+=(s,e)=>{playing=null;ReportSession();};
        playing.Show();
        ReportSession();
        return true;
    }
    async void ClearGame(string folder){
        if(MessageBox.Show(this,"将清除此档案的天凤登录和站点偏好。请先备份引继码。兔兔笔记与战绩会保留。","清除本机天凤数据",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
        clearing=true;
        try{
            using(var temp=new WebView2{Visible=false}){
                Controls.Add(temp);
                var env=await CoreWebView2Environment.CreateAsync(null,folder);
                if(closing)return;
                await temp.EnsureCoreWebView2Async(env);
                await temp.CoreWebView2.Profile.ClearBrowsingDataAsync();
            }
            PlayInfo("已清除此档案的本机天凤数据。");
        }catch{PlayInfo("清除未完成，请关闭天凤窗口后重试。");}
        finally{clearing=false;}
    }
    sealed class PlayWindow : Form {
        readonly Tutu app;
        readonly string replay;
        public readonly string Lobby;
        internal static string LobbyUrl(string number){return "https://tenhou.net/3/"+(number==null?"":"?L"+number);}
        readonly GameLook look;
        readonly ToolStripLabel lookStatus=new ToolStripLabel();
        readonly Timer layoutTimer=new Timer{Interval=850};
        int tableWidth,tableHeight,measureTries;
        bool measuring;
        void ScheduleMeasure(){
            if(Temporary||replay!=null||IsDisposed||game.CoreWebView2==null)return;
            measureTries=0;layoutTimer.Stop();layoutTimer.Interval=850;layoutTimer.Start();
        }
        async void MeasureTable(){
            if(measuring)return;
            layoutTimer.Stop();
            measuring=true;
            try{
                var size=await GameLook.Measure(game.CoreWebView2);
                if(IsDisposed)return;
                if(size==null||size.Length!=2||size[0]<200||size[1]<150||size[0]>16000||size[1]>16000){
                    if(++measureTries<5)layoutTimer.Start();
                    return;
                }
                if(tableWidth==size[0]&&tableHeight==size[1])return;
                tableWidth=size[0]; tableHeight=size[1];
                app.WatchPost(new {type="table-size",profile=Path.GetFileName(Folder),width=tableWidth,height=tableHeight,
                    stamp=look!=null&&look.NeedsSize(tableWidth,tableHeight)?look.Stamp:null});
            }catch{}
            finally{
                measuring=false;
                // Tenhou can change the board layout without resizing the host.
                if(!IsDisposed&&!finishing&&!layoutTimer.Enabled&&measureTries<5){
                    layoutTimer.Interval=5000;layoutTimer.Start();
                }
            }
        }
        public async void UpdateTable(GameLook.Snapshot frame){
            if(look==null||frame==null||frame.width!=tableWidth||frame.height!=tableHeight)return;
            try{await look.Resize(game.CoreWebView2,frame);}
            catch{if(!IsDisposed)lookStatus.Text="桌布尺寸同步失败";}
        }
        public readonly string Folder;
        public readonly bool Temporary;
        readonly WebView2 game=new WebView2{Dock=DockStyle.Fill};
        readonly WebView2 side=new WebView2{Dock=DockStyle.Right,Width=310};
        readonly ToolStripLabel state=new ToolStripLabel("正在连接天凤…");
        readonly ToolStripButton retry=new ToolStripButton("重试"){Enabled=false};
        // Read only the official local replay slots. No live hand, login fields,
        // general browser storage enumeration or page-to-native message bridge.
        const string ReadList=@"(owner=>{
          if(location.origin!=='https://tenhou.net'||!/^\/3\/(?:index\.html)?$/.test(location.pathname))return null;
          const items=[],rooms=[];
          let foreign=false,waiting=false,unknown=false;
          const next=Number(localStorage.getItem('lognext'))||0;
          for(let n=0;n<40;n++){
            const raw=localStorage.getItem('log'+((next+n)%40));
            if(!raw)continue;
            try{
              const {log,oya,uname,sc}=JSON.parse(raw);
              if(!Array.isArray(uname)||!uname[0]){unknown=true;continue}
              if(uname[0]!==owner){foreign=true;continue}
              if(!sc){
                if(typeof log==='string'&&/^20\d{8}gm-[a-f0-9]{4}-(?!0000-)[1-9]\d{3,5}-[a-z0-9]{8,24}$/i.test(log)&&Number.isInteger(oya)&&oya>=0&&oya<4)
                  rooms.push({log,tw:(4-oya)%4});
                else if(n===39)waiting=true;
                continue
              }
              if(typeof log!=='string'||log.length>80||typeof sc!=='string'||sc.length>256||
                 !Number.isInteger(oya)||uname.length>4||uname.some(s=>s!=null&&(typeof s!=='string'||s.length>40))){
                 unknown=true;continue
              }
              items.push({log,oya,uname,sc});
            }catch{unknown=true}
          }
          return {items,rooms,foreign,waiting,unknown}
        })";
        readonly ToolStripLabel archiveState=new ToolStripLabel();
        readonly Timer scanTimer=new Timer{Interval=3000};
        readonly HttpClient imports=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(4)};
        readonly string owner;
        string lastBatch;
        Task scan;
        bool paused,confirmed,finishing;
        public bool ClosingApp;
        public void Pause(){
            paused=true;
            scanTimer.Stop();
            archiveState.Text="自动归档已暂停";
        }
        public void Resume(string name){
            if(Temporary||replay!=null)return;
            if(String.IsNullOrEmpty(owner)||name!=owner){
                archiveState.Text="切换档案后请重新打开天凤";
                return;
            }
            lastBatch=null;
            paused=false;scanTimer.Start();Scan();
        }
        public void RoomSaved(string name){
            if(!paused&&!Temporary&&name==owner&&replay==null)ArchiveStatus("已补收个室牌谱");
        }
        void ArchiveStatus(string text){
            archiveState.Text=text;
            if(!Temporary&&!String.IsNullOrEmpty(owner)&&app.playing==this)
                app.WatchPost(new {type="archive-status",owner,text});
        }
        void Scan(){
            if(scan==null||scan.IsCompleted)scan=ReadPersonal();
        }
        async Task ReadPersonal(){
            if(paused||Temporary||replay!=null||String.IsNullOrEmpty(owner)||IsDisposed||game.CoreWebView2==null)return;
            try{
                var web=game.CoreWebView2;
                if(!web.Source.StartsWith("https://tenhou.net/3/",StringComparison.Ordinal))return;
                var serializer=new JavaScriptSerializer();
                var value=await game.ExecuteScriptAsync(ReadList+"("+serializer.Serialize(owner)+")");
                if(IsDisposed||paused||value=="null"||value==lastBatch)return;
                if(owner==null||value.Length>65536)return;
                var list=serializer.Deserialize<ReplayList>(value);
                if(list==null||list.items==null)return;
                var status="自动归档已开启 · 本档案暂无牌谱";
                var rejected=0;
                if(list.items.Length>0||list.rooms.Length>0){
                    var json=serializer.Serialize(new {owner,items=list.items,rooms=list.rooms});
                    using(var request=new HttpRequestMessage(HttpMethod.Post,Origin+"personal")){
                        request.Headers.Authorization=new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",app.replayToken);
                        request.Content=new StringContent(json,System.Text.Encoding.UTF8,"application/json");
                        using(var response=await imports.SendAsync(request)){
                            response.EnsureSuccessStatusCode();
                            var result=serializer.Deserialize<Receipt>(await response.Content.ReadAsStringAsync());
                            if(IsDisposed||paused)return;
                            rejected=result.rejected;
                            if(result.pending>0)app.WatchPost(new {type="room-pending",owner});
                            if(result.added>0){
                                status="已归档 "+result.added+" 场";
                                if(lastBatch!=null&&look!=null&&tableWidth>0&&tableHeight>0)
                                    app.WatchPost(new {type="table-size",profile=Path.GetFileName(Folder),width=tableWidth,height=tableHeight,stamp=look.Stamp,rotate=true});
                                app.WatchPost(new {type="play-archived",owner,added=result.added});
                            }else if(result.matched>0)status="个人牌谱已同步";
                            else status=result.pending>0?"个室待核对 · 结算后后台补收":"个人牌谱已检查";
                        }
                    }
                }else if(list.foreign)status="未匹配档案昵称，请核对";
                if(rejected>0||list.unknown)status+=" · 有未识别的记录";
                if(list.waiting)status="等待结算 · 赛后自动归档";
                ArchiveStatus(status);
                lastBatch=value;
            }catch{if(!IsDisposed&&!paused)ArchiveStatus("自动归档稍后重试");}
        }
        class ReplayList {
            public object[] items {get;set;}
            public object[] rooms {get;set;}
            public bool foreign {get;set;}
            public bool waiting {get;set;}
            public bool unknown {get;set;}
        }
        class Receipt {
            public int added {get;set;}
            public int matched {get;set;}
            public int rejected {get;set;}
            public int pending {get;set;}
        }
        async void ConfirmClose(object sender,FormClosingEventArgs e){
            if(confirmed||replay!=null)return;
            e.Cancel=true;
            if(finishing)return;
            if(MessageBox.Show(this,"关闭可能中断对局。确认已经结束并关闭天凤窗口？","兔兔",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){
                ClosingApp=false;
                return;
            }
            finishing=true;scanTimer.Stop();
            archiveState.Text="正在检查最后一场…";
            await Task.Yield();
            if(scan!=null)await Task.WhenAny(scan,Task.Delay(3000));
            if(!IsDisposed)await Task.WhenAny(ReadPersonal(),Task.Delay(5000));
            if(IsDisposed)return;
            confirmed=true;
            Close();
            if(ClosingApp&&!app.IsDisposed)app.BeginInvoke(new Action(app.Close));
        }
        protected override void Dispose(bool disposing){
            if(disposing){layoutTimer.Dispose();scanTimer.Dispose();imports.Dispose();}
            base.Dispose(disposing);
        }
        public PlayWindow(Tutu host,string folder,bool temporary,string url,string name=null,GameLook appearance=null,string lobby=null){
            Lobby=lobby;
            look=temporary||url!=null?null:appearance;
            owner=temporary||url!=null?null:name;
            scanTimer.Tick+=(s,e)=>Scan();
            layoutTimer.Tick+=(s,e)=>MeasureTable();
            game.SizeChanged+=(s,e)=>ScheduleMeasure();
            app=host; Folder=folder; Temporary=temporary; replay=url;
            Icon=host.Icon; Text=url!=null?"兔兔 · 天凤回放":temporary?"兔兔 · 临时对局":"兔兔 · 天凤对局";
            Size=new Size(1360,840);MinimumSize=new Size(760,500);StartPosition=FormStartPosition.CenterScreen;
            WindowState=FormWindowState.Maximized;
            BackColor=Color.FromArgb(20,20,23);
            var bar=new ToolStrip{GripStyle=ToolStripGripStyle.Hidden,BackColor=BackColor,ForeColor=Color.Wheat,Padding=new Padding(8,4,8,4)};
            var toggle=new ToolStripButton("同桌战绩");
            toggle.Click+=(s,e)=>{side.Visible=!side.Visible;game.Focus();};
            var back=new ToolStripButton("返回兔兔");
            back.Click+=(s,e)=>{if(app.WindowState==FormWindowState.Minimized)app.WindowState=FormWindowState.Normal;app.Show();app.Activate();};
            retry.Click+=(s,e)=>{if(game.CoreWebView2!=null)game.Reload();else StartGame();};
            bar.Items.Add(back);if(url==null)bar.Items.Add(toggle);
            bar.Items.Add(retry);bar.Items.Add(state);
            if(look!=null){lookStatus.Text="准备应用外观…";bar.Items.Add(lookStatus);}
            if(url==null){
                bar.Items.Add(new ToolStripSeparator());
                bar.Items.Add(archiveState);
                archiveState.Text=temporary?"临时使用 · 不归档":String.IsNullOrEmpty(owner)?"未设置昵称 · 不归档":"等待个人牌谱列表";
            }
            Controls.Add(game);if(url==null)Controls.Add(side);Controls.Add(bar);
            Shown+=(s,e)=>{StartGame();if(url==null){side.Visible=ClientSize.Width>=1140;StartSide();}};
            FormClosing+=ConfirmClose;
        }
        async void StartSide(){
            try{
                await side.EnsureCoreWebView2Async(app.browser.CoreWebView2.Environment);
                var web=side.CoreWebView2;
                web.Settings.AreHostObjectsAllowed=false;web.Settings.IsWebMessageEnabled=false;
                web.NavigationStarting+=(s,e)=>e.Cancel=e.Uri!=Origin+"?tools";
                web.NewWindowRequested+=(s,e)=>e.Handled=true;
                web.Navigate(Origin+"?tools");
            }catch{if(!IsDisposed){side.Visible=false;state.Text="侧栏不可用，可返回兔兔查询。";}}
        }
        static bool Official(string url){
            Uri uri;
            return Uri.TryCreate(url,UriKind.Absolute,out uri)&&uri.Scheme=="https"&&uri.IsDefaultPort&&uri.Host=="tenhou.net"&&uri.UserInfo=="";
        }
        async void StartGame(){
            retry.Enabled=false;
            try{
                var env=await CoreWebView2Environment.CreateAsync(null,Folder);
                if(IsDisposed)return;
                var opts=env.CreateCoreWebView2ControllerOptions();
                opts.IsInPrivateModeEnabled=Temporary;
                await game.EnsureCoreWebView2Async(env,opts);
                if(IsDisposed)return;
                var web=game.CoreWebView2;
                web.Settings.AreHostObjectsAllowed=false;web.Settings.IsWebMessageEnabled=false;
                web.Settings.IsPasswordAutosaveEnabled=false;web.Settings.IsGeneralAutofillEnabled=false;
                web.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
                web.DownloadStarting+=(s,e)=>e.Cancel=true;
                web.NavigationStarting+=(s,e)=>{e.Cancel=!Official(e.Uri);};
                web.NewWindowRequested+=(s,e)=>{
                    e.Handled=true;
                    if(e.IsUserInitiated&&Official(e.Uri)&&replay==null)app.Replay(new Uri(e.Uri).Query.TrimStart('?'));
                };
                if(look!=null)await look.Install(web);
                if(IsDisposed)return;
                web.NavigationCompleted+=async (s,e)=>{
                    if(IsDisposed)return;
                    retry.Enabled=!e.IsSuccess||e.HttpStatusCode>=400;
                    if(!retry.Enabled&&!paused&&!String.IsNullOrEmpty(owner)){lastBatch=null;scanTimer.Start();Scan();}
                    state.Text=retry.Enabled?"连接失败，请重试":replay!=null?"天凤回放":Temporary?"临时使用 · 关闭后结束会话":"天凤官方页面 · 本机保留站点资料";
                    if(!retry.Enabled){tableWidth=tableHeight=0;ScheduleMeasure();}
                    if(look!=null&&!retry.Enabled&&web.Source.StartsWith("https://tenhou.net/3/",StringComparison.Ordinal)){
                        bool ok=false;
                        try{ok=await look.Verify(web);}catch{}
                        if(IsDisposed)return;
                        lookStatus.Text=ok?look.Summary:"未能确认外观设置";
                        app.WatchPost(new {type="look-status",profile=Path.GetFileName(Folder),stamp=look.Stamp,ok,restore=look.Restore,text=lookStatus.Text});
                    }
                };
                web.Navigate(replay??LobbyUrl(Lobby));
            }catch{if(!IsDisposed){state.Text="天凤页面未能启动";retry.Enabled=true;}}
        }
    }
}
