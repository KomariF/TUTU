using System;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using System.IO;
using System.Linq;

sealed partial class Tutu {
    static async Task WaitUntil(Func<Task<bool>> check){
        for(int i=0;i<80;i++){if(await check())return;await Task.Delay(350);}
        throw new Exception("Timeout waiting for WebView");
    }
    // The test build substitutes this page only for a new, isolated fixture profile.
    // No fixture data is written to a live game page or the installed app.
    static void MockBranch(CoreWebView2 web){
        web.AddWebResourceRequestedFilter("https://riichi.miai.moe/r/fixture/*",CoreWebView2WebResourceContext.All);
        web.WebResourceRequested+=(s,e)=>{
            e.Response=web.Environment.CreateWebResourceResponse(new MemoryStream(System.Text.Encoding.UTF8.GetBytes("<title>Offline branch</title>")),200,"OK","Content-Type: text/html");
        };
    }
    static void OpenFixture(CoreWebView2 web){
        web.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
        web.WebResourceRequested+=(sender,args)=>{
            var html="<html><title>Fixture</title><body>Local fixture only</body></html>";
            args.Response=web.Environment.CreateWebResourceResponse(new MemoryStream(System.Text.Encoding.UTF8.GetBytes(html)),200,"OK","Content-Type: text/html");
        };
        web.Navigate("https://tenhou.net/3/");
    }
    async Task<WebView2> Fixture(){
        playing=new PlayWindow(this,Path.Combine(home,"Fixture"),false,null,"兔兔"){Opacity=0,ShowInTaskbar=false};
        playing.Show();
        var control=playing.Controls.OfType<WebView2>().First(x=>x.Dock==DockStyle.Fill);
        await WaitUntil(async()=>control.CoreWebView2!=null && await control.ExecuteScriptAsync("document.title==='Fixture'")=="true");
        return control;
    }
    async Task TestGameLook(){
        // Exercise the shipped settings UI and serialization, without starting
        // a game or supplying a Tenhou login to the isolated browser.
        var main=browser.CoreWebView2;
        PlayRequest sent=null;
        EventHandler<CoreWebView2WebMessageReceivedEventArgs> capture=(s,e)=>{
            if(e.Source!=Origin||!e.WebMessageAsJson.StartsWith("{"))return;
            var message=new System.Web.Script.Serialization.JavaScriptSerializer().Deserialize<PlayRequest>(e.WebMessageAsJson);
            if(message.type=="play-open")sent=message;
        };
        main.WebMessageReceived+=capture;
        await main.ExecuteScriptAsync("document.querySelector('#settings').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("!!document.querySelector('#applyGame')")=="true");
        await main.ExecuteScriptAsync(@"(async()=>{
          window.setFile=(selector,file)=>{
            const box=document.querySelector(selector),dt=new DataTransfer();
            dt.items.add(file);box.files=dt.files;box.dispatchEvent(new Event('change'));
          };
          const color=document.querySelector('#backPicker');
          color.value='#81d8cf';color.dispatchEvent(new Event('input'));
          const image=await (await fetch('/moon.jpg')).blob();
          setFile('[data-file=cloth]',new File([image],'local.jpg',{type:'image/jpeg'}));
        })()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('#assets').textContent==='local.jpg'")=="true");
        await main.ExecuteScriptAsync(@"setFile('#voiceFile',new File([JSON.stringify({ver:1,se:{26:{url:'https://cdn.tenhou.net/3/res/snd/26.wav'}}})],'local.json',{type:'application/json'}))");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelectorAll('#voiceButtons button').length===1")=="true");
        await main.ExecuteScriptAsync("document.querySelector('#applyGame').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('#lookStatus').textContent.includes('已关联')")=="true");
        await main.ExecuteScriptAsync("document.querySelector('#gameNav').click();document.querySelector('#play').click()");
        await WaitUntil(async()=>{await Task.Delay(5);return sent!=null;});
        main.WebMessageReceived-=capture;
        if(sent.look==null||sent.look.back!="81d8cf"||sent.look.sounds.Count!=1||sent.look.table==null)throw new Exception("Desktop look payload");
        var path=Path.Combine(home,"GameProfiles",sent.profile);
        var data=sent.look;
        Console.WriteLine("PASS native desktop settings, local JPEG, RGB and SE handoff");
        var look=new GameLook(data);
        playing=new PlayWindow(this,path,false,null,null,look){Opacity=0,ShowInTaskbar=false};
        playing.Show();
        var game=playing.Controls.OfType<WebView2>().First(x=>x.Dock==DockStyle.Fill);
        await WaitUntil(async()=>game.CoreWebView2!=null&&await game.ExecuteScriptAsync("location.origin==='https://tenhou.net'&&document.readyState==='complete'")=="true");
        var web=game.CoreWebView2;
        if(!await look.Verify(web))throw new Exception("Settings verification");
        await WaitUntil(async()=>{await Task.Delay(5);return look.TableRequested&&look.ConfigRequested;});
        Console.WriteLine("PASS official client requested local table and SE");
        var size=await GameLook.Measure(web);
        if(size==null||size[0]<=0||size[1]<=0)throw new Exception("No official board size");
        await WaitUntil(async()=>await web.ExecuteScriptAsync("document.querySelector('div[style*=tutu-assets]').style.backgroundImage.includes('?frame=')")=="true");
        await main.ExecuteScriptAsync("document.querySelector('#settings').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('#tableSize')?.textContent.includes('"+size[0]+" × "+size[1]+"')")=="true");
        Console.WriteLine("PASS actual table width "+size[0]+" height "+size[1]);
        await game.ExecuteScriptAsync(@"(async()=>{
          const img=new Image();img.src=localStorage.backgroundImage;await img.decode();
          const sounds=await (await fetch(localStorage.se)).json();
          const el=document.querySelector('div[style*=tutu-assets]');
          window.testOK=Math.abs(img.naturalWidth/img.naturalHeight-el.clientWidth/el.clientHeight)<.002&&
            sounds.se[26].url.endsWith('26.wav')&&localStorage.msk==='81d8cf';
        })()");
        await WaitUntil(async()=>await game.ExecuteScriptAsync("window.testOK")=="true");
        var side=playing.Controls.OfType<WebView2>().First(x=>x.Dock==DockStyle.Right);
        playing.WindowState=FormWindowState.Normal;
        playing.Size=new System.Drawing.Size(1100,690);
        side.Visible=false;
        await WaitUntil(async()=>await main.ExecuteScriptAsync("!document.querySelector('#tableSize').textContent.includes('"+size[0]+" × "+size[1]+"')")=="true");
        side.Visible=true;
        await Task.Delay(1600);
        await WaitUntil(async()=>{
            var measured=await GameLook.Measure(web);
            if(measured==null||look.NeedsSize(measured[0],measured[1]))return false;
            return await main.ExecuteScriptAsync("document.querySelector('#tableSize').textContent.includes('"+measured[0]+" × "+measured[1]+"')")=="true";
        });
        Console.WriteLine("PASS resizing with sidebar, desktop preview and game board match");
        var previousTable=await game.ExecuteScriptAsync("localStorage.backgroundImage");
        playing.Dispose();
        var privateLook=new GameLook(data);
        playing=new PlayWindow(this,path,false,null,null,privateLook,"7396"){Opacity=0,ShowInTaskbar=false};
        playing.Show();
        game=playing.Controls.OfType<WebView2>().First(x=>x.Dock==DockStyle.Fill);
        await WaitUntil(async()=>game.CoreWebView2!=null&&await game.ExecuteScriptAsync("location.search==='?L7396'&&document.readyState==='complete'")=="true");
        if(!await privateLook.Verify(game.CoreWebView2)||previousTable==await game.ExecuteScriptAsync("localStorage.backgroundImage"))
            throw new Exception("Private room reused old table URL");
        await WaitUntil(async()=>privateLook.TableRequested&&privateLook.ConfigRequested&&await game.ExecuteScriptAsync("localStorage.msk==='81d8cf'&&!!document.querySelector('div[style*=tutu-assets]')")=="true");
        Console.WriteLine("PASS private room fresh table, RGB and SE");
        await game.ExecuteScriptAsync("localStorage.msk='aabbcc'");
        playing.Dispose();
        var restore=new GameLook(new GameLook.Snapshot{restore=true});
        playing=new PlayWindow(this,path,false,null,null,restore){Opacity=0,ShowInTaskbar=false};
        playing.Show();
        game=playing.Controls.OfType<WebView2>().First(x=>x.Dock==DockStyle.Fill);
        await WaitUntil(async()=>game.CoreWebView2!=null&&await game.ExecuteScriptAsync("location.origin==='https://tenhou.net'&&document.readyState==='complete'")=="true");
        if(!await restore.Verify(game.CoreWebView2)||await game.ExecuteScriptAsync("localStorage.msk==='aabbcc'&&!localStorage.backgroundImage&&!localStorage.se")!="true")throw new Exception("Restore preferences");
        playing.Dispose();ReportSession();
        Console.WriteLine("PASS Tenhou native resources, exact RGB, restore, manual setting preserved");
    }
    async Task TestPersonal(){
        var main=browser.CoreWebView2;
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click();document.querySelector('#mine').value='兔兔';document.querySelector('#bind').click()");
        var control=await Fixture();
        await control.ExecuteScriptAsync(@"window.first={log:'2026121419gm-0051-0000-12345678',oya:2,uname:['兔兔','','白','南']};
          localStorage.lognext='1';localStorage.log0=JSON.stringify(first);
          localStorage.log1=JSON.stringify({...first,log:'2026121418gm-0009-0000-98765432',uname:['南','青','白','兔兔'],sc:'0,45,0,12,0,-18,0,-39'});
          localStorage.log2='invalid';");
        await Task.Delay(3500);
        if(await main.ExecuteScriptAsync("document.querySelectorAll('.book').length")!="0")throw new Exception("Imported unfinished/foreign");
        await main.ExecuteScriptAsync("document.querySelector('#gameNav').click()");
        var elapsed=System.Diagnostics.Stopwatch.StartNew();
        await control.ExecuteScriptAsync("first.sc='0,45.0,0,0,0,-36.7,0,-8.3';localStorage.log0=JSON.stringify(first)");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('.recentGame a')?.href.endsWith('&tw=2') && document.querySelector('#playMessage').textContent.includes('归档')")=="true");
        Console.WriteLine("PASS live archive notification and recent replay");
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('.book .pill')?.innerText==='本人视角'")=="true");
        await main.ExecuteScriptAsync("document.querySelector('.book').open=true");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('.book a')?.href.endsWith('&tw=2') && document.querySelector('.book summary').innerText.includes('+45.0')")=="true");
        if(elapsed.ElapsedMilliseconds>=10000)throw new Exception("Sanma archive exceeded 10 s");
        Console.WriteLine("PASS sanma settlement to home and library in "+elapsed.ElapsedMilliseconds+" ms");
        // The next result arrives while the library stays open. Its seat is
        // independent of finishing position. No manual refresh is allowed.
        await control.ExecuteScriptAsync(@"window.second={log:'2026121422gm-0009-7396-11223355',oya:3,uname:['兔兔','青','白','南']};
          localStorage.lognext='6';localStorage.log5=JSON.stringify(second);");
        await Task.Delay(3500);
        if(await main.ExecuteScriptAsync("document.querySelectorAll('.book').length")!="1")throw new Exception("Unfinished yonma");
        elapsed.Restart();
        await control.ExecuteScriptAsync("second.sc='0,-18,0,12,0,45,0,-39';localStorage.log5=JSON.stringify(second)");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelectorAll('.book').length===2 && document.querySelector('.book summary').innerText.includes('-18.0')")=="true");
        await main.ExecuteScriptAsync("document.querySelector('#gameNav').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('.recentGame a')?.href.endsWith('11223355&tw=1')")=="true");
        if(elapsed.ElapsedMilliseconds>=10000)throw new Exception("Yonma archive exceeded 10 s");
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('.book .pill')?.textContent==='个室' && document.querySelector('#bookStats').textContent.includes('4 人 · 0 场')")=="true");
        Console.WriteLine("PASS private archive and ranking isolation");
        Console.WriteLine("PASS yonma settlement to library and home in "+elapsed.ElapsedMilliseconds+" ms");
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click()");
        await control.ExecuteScriptAsync("localStorage.log3=JSON.stringify({...first,log:'2026121420gm-0009-0000-11223344',oya:0,uname:['兔兔','青','白','南'],sc:'0,-18,0,12,0,45,0,-39'})");
        playing.Close();
        await WaitUntil(async()=>{await Task.Delay(5);return playing.IsDisposed;});
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelectorAll('.book').length===3")=="true");
        Console.WriteLine("PASS close flush");
        control=await Fixture();
        await Task.Delay(3600);
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelectorAll('.book').length===3")=="true");
        await main.ExecuteScriptAsync("document.querySelector('#settings').click();document.querySelector('#unbind').click()");
        await control.ExecuteScriptAsync(@"localStorage.log4=JSON.stringify({...JSON.parse(localStorage.log0),log:'2026121421gm-0051-0000-55555555'})");
        await Task.Delay(3600);
        await main.ExecuteScriptAsync("document.querySelector('#mine').value='兔兔';document.querySelector('#bind').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelectorAll('.book').length===3")=="true");
        Console.WriteLine("PASS reopen, deduplication, stop collecting");
    }
    internal static int RunPlayTest(){
        int result=1;
        using(var app=new Tutu()){
            app.Opacity=0;app.ShowInTaskbar=false;
            app.Shown+=async (sender,args)=>{
                try{
                    await WaitUntil(async()=>app.browser.CoreWebView2!=null && await app.browser.ExecuteScriptAsync("document.readyState==='complete' && !!document.querySelector('#gameNav')?.onclick")== "true");
                    var main=app.browser.CoreWebView2;
                    if(PlayWindow.LobbyUrl("7396")!="https://tenhou.net/3/?L7396")throw new Exception("Room URL");
                    Console.WriteLine("PASS desktop shell and room path");
                    main.WebMessageReceived+=(s,e)=>Console.WriteLine("Test message received from "+e.Source);
                    await main.ExecuteScriptAsync("document.querySelector('#gameNav').click();document.querySelector('#play').click()");
                    await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('#playMessage')?.textContent.includes('离线')")=="true");
                    Console.WriteLine("PASS offline bridge");
                    await main.ExecuteScriptAsync("document.querySelector('#rankNav').click()");
                    await WaitUntil(async()=>await main.ExecuteScriptAsync("!document.querySelector('#rankRetry').hidden")=="true");
                    await main.ExecuteScriptAsync("document.querySelector('#rankRetry').click()");
                    await WaitUntil(async()=>await main.ExecuteScriptAsync("!document.querySelector('#rankRetry').hidden")=="true");
                    await main.ExecuteScriptAsync("document.querySelector('#gameNav').click()");
                    Console.WriteLine("PASS offline ranking fallback");
                    await main.ExecuteScriptAsync("document.querySelector('#aiNav').click();document.querySelector('#roomNo').value='5246';document.querySelector('#roomNo').oninput();document.querySelector('#dispatch').click()");
                    await WaitUntil(()=>Task.FromResult(app.dispatchWindow!=null));
                    var miai=app.dispatchWindow.Controls.OfType<WebView2>().Single();
                    await WaitUntil(async()=>miai.CoreWebView2!=null && await miai.ExecuteScriptAsync("document.querySelector('[data-test-sent]')!==null && document.querySelector('input[placeholder=\"1234\"]')?.value==='5246' && Array.from(document.querySelectorAll('button[aria-pressed=true]')).some(b=>b.offsetWidth&&b.textContent==='2')")=="true");
                    var original=miai.Source.AbsoluteUri;
                    foreach(string kind in new[]{"simulate","take-over"}){
                        string path="/r/fixture/"+kind+"/42/actual";
                        await miai.ExecuteScriptAsync("window.open('"+path+"','_blank','noopener')");
                        await WaitUntil(()=>Task.FromResult(app.dispatchWindow.OwnedForms.Length==1));
                        var child=app.dispatchWindow.OwnedForms.Single();
                        var branch=child.Controls.OfType<WebView2>().Single();
                        await WaitUntil(async()=>branch.CoreWebView2!=null && await branch.ExecuteScriptAsync("document.title==='Offline branch' && location.pathname==='"+path+"'")=="true");
                        if(miai.Source.AbsoluteUri!=original||branch.CoreWebView2.Settings.IsWebMessageEnabled)throw new Exception("Branch isolation failed");
                        child.Close();
                        Console.WriteLine("PASS Miai branch "+kind);
                    }
                    app.dispatchWindow.Close();
                    Console.WriteLine("PASS Miai official dispatch form, no submission");
                    await main.ExecuteScriptAsync("document.querySelector('#gameNav').click()");
                    app.playing=new PlayWindow(app,Path.Combine(app.home,"TestGame"),true,null){Opacity=0,ShowInTaskbar=false};
                    var window=app.playing;
                    window.Show();
                    var game=window.Controls.OfType<WebView2>().First(x=>x.Dock==DockStyle.Fill);
                    var side=window.Controls.OfType<WebView2>().First(x=>x.Dock==DockStyle.Right);
                    await WaitUntil(async()=>side.CoreWebView2!=null && await side.ExecuteScriptAsync("!!document.querySelector('#lookupOther')")=="true");
                    Console.WriteLine("PASS sidebar");
                    await WaitUntil(async()=>game.CoreWebView2!=null && await game.ExecuteScriptAsync("location.hostname==='tenhou.net' && document.readyState==='complete' && !!document.body")=="true");
                    var web=game.CoreWebView2;
                    Console.WriteLine(web.DocumentTitle);
                    if(web.Settings.AreHostObjectsAllowed||web.Settings.IsWebMessageEnabled||!web.Profile.IsInPrivateModeEnabled||web.Environment.UserDataFolder==main.Environment.UserDataFolder)throw new Exception("Isolation");
                    app.ReportSession();
                    await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('#play').innerText.includes('返回天凤')")=="true");
                    window.WindowState=FormWindowState.Minimized;
                    await main.ExecuteScriptAsync("for(let i=0;i<3;i++)document.querySelector('#play').click()");
                    await WaitUntil(async()=>{await Task.Yield();return window.WindowState!=FormWindowState.Minimized;});
                    if(app.playing!=window||app.playing.IsDisposed)throw new Exception("Lost original game");
                    Console.WriteLine("PASS three returns focus the same game");
                    await main.ExecuteScriptAsync("document.querySelector('#home').click()");
                    await Task.Delay(500);
                    if(window.IsDisposed||web.Source.IndexOf("https://tenhou.net/")!=0)throw new Exception("Game lost");
                    using(var output=File.Create("game.png"))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                    Console.WriteLine("PASS isolated official view and return");
                    app.playing.Dispose();app.ReportSession();
                    await app.TestGameLook();
                    await app.TestPersonal();
                    result=0;
                }catch(Exception e){Console.WriteLine(e);Console.WriteLine(app.browser.Source);}
                finally{if(app.playing!=null)app.playing.Dispose();app.Close();}
            };
            Application.Run(app);
        }
        return result;
    }
}
class PlayTest {
    [STAThread]static int Main(){Application.EnableVisualStyles();return Tutu.RunPlayTest();}
}
