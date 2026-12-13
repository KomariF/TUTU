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
        await control.ExecuteScriptAsync("first.sc='0,45.0,0,0,0,-36.7,0,-8.3';localStorage.log0=JSON.stringify(first)");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('.book .pill')?.innerText==='本人视角'")=="true");
        await main.ExecuteScriptAsync("document.querySelector('.book').open=true");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('.book a')?.href.endsWith('&tw=2') && document.querySelector('.book summary').innerText.includes('+45.0')")=="true");
        Console.WriteLine("PASS automatic post-settlement import and perspective");
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click()");
        await control.ExecuteScriptAsync("localStorage.log3=JSON.stringify({...first,log:'2026121420gm-0009-0000-11223344',oya:0,uname:['兔兔','青','白','南'],sc:'0,-18,0,12,0,45,0,-39'})");
        playing.Close();
        await WaitUntil(async()=>{await Task.Delay(5);return playing.IsDisposed;});
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelectorAll('.book').length===2")=="true");
        Console.WriteLine("PASS close flush");
        control=await Fixture();
        await Task.Delay(3600);
        await main.ExecuteScriptAsync("document.querySelector('#libraryNav').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelectorAll('.book').length===2")=="true");
        await main.ExecuteScriptAsync("document.querySelector('#settings').click();document.querySelector('#unbind').click()");
        await control.ExecuteScriptAsync(@"localStorage.log4=JSON.stringify({...JSON.parse(localStorage.log0),log:'2026121421gm-0051-0000-55555555'})");
        await Task.Delay(3600);
        await main.ExecuteScriptAsync("document.querySelector('#mine').value='兔兔';document.querySelector('#bind').click()");
        await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelectorAll('.book').length===2")=="true");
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
                    Console.WriteLine("PASS desktop shell");
                    main.WebMessageReceived+=(s,e)=>Console.WriteLine("Test message received from "+e.Source);
                    await main.ExecuteScriptAsync("document.querySelector('#gameNav').click();document.querySelector('#play').click()");
                    await WaitUntil(async()=>await main.ExecuteScriptAsync("document.querySelector('#playMessage')?.textContent.includes('离线')")=="true");
                    Console.WriteLine("PASS offline bridge");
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
                    await main.ExecuteScriptAsync("document.querySelector('#home').click()");
                    await Task.Delay(500);
                    if(window.IsDisposed||web.Source.IndexOf("https://tenhou.net/")!=0)throw new Exception("Game lost");
                    using(var output=File.Create("game.png"))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                    Console.WriteLine("PASS isolated official view and return");
                    app.playing.Dispose();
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
