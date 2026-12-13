using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed partial class Tutu {
    async Task AwaitRank(string condition){
        for(int i=0;i<70;i++){
            if(browser.CoreWebView2!=null&&await browser.ExecuteScriptAsync("!!("+condition+")")=="true")return;
            await Task.Delay(300);
        }
        throw new Exception("Timeout: "+condition);
    }
    async Task CheckRank(int index,string shot){
        var web=browser.CoreWebView2;
        await AwaitRank("document.querySelectorAll('.board"+index+" .rankPlayer').length>=3&&!document.querySelector('#rankStage').hasAttribute('aria-busy')");
        if(Controls.OfType<WebView2>().Count()!=1||web.Source!=Origin)throw new Exception("Unexpected external view");
        if(await web.ExecuteScriptAsync(@"!document.querySelector('iframe') &&
            !performance.getEntriesByType('resource').some(e=>e.name.includes('nodocchi.moe')) &&
            document.body.scrollWidth<=innerWidth && !localStorage.getItem('tutu.recentPlayers')")!="true")
            throw new Exception("Unexpected frame, remote request, overflow or history");
        await Task.Delay(250);
        using(var output=File.Create(shot+".png"))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
        Console.WriteLine("PASS "+shot+" "+await web.ExecuteScriptAsync("document.querySelectorAll('.rankPlayer').length"));
    }
    internal static int RunRankTest(){
        using(var app=new Tutu()){
            int result=1;
            app.ShowInTaskbar=false;app.Opacity=0;
            app.Shown+=async(s,e)=>{
                try{
                    await app.AwaitRank("document.querySelector('#play')");
                    var main=app.browser.CoreWebView2;
                    if(await main.ExecuteScriptAsync("performance.getEntriesByType('resource').some(e=>e.name.includes('/rankings?'))")!="false")
                        throw new Exception("Prefetched before click");
                    await main.ExecuteScriptAsync("document.querySelector('#rankNav').click()");
                    await app.CheckRank(0,"grade");
                    await main.ExecuteScriptAsync("document.querySelector('[data-key=high]').click()");
                    await app.AwaitRank("document.querySelectorAll('.rankNew').length===document.querySelectorAll('.rankPlayer').length");
                    for(int i=1;i<=2;i++){
                        await main.ExecuteScriptAsync("document.querySelectorAll('.rankTabs button')["+i+"].click()");
                        await app.CheckRank(i,i==1?"top":"hot");
                    }
                    await main.ExecuteScriptAsync("document.querySelector('#rankRefresh').click()");
                    await app.AwaitRank("!document.querySelector('#rankRefresh').disabled&&document.querySelector('.board2')");
                    await main.ExecuteScriptAsync("document.querySelectorAll('.rankTabs button').forEach(b=>b.click());document.querySelector('#gameNav').click()");
                    app.ClientSize=new System.Drawing.Size(420,560);
                    await Task.Delay(300);
                    await main.ExecuteScriptAsync("document.querySelector('#rankNav').click()");
                    await app.CheckRank(2,"hot-narrow");
                    for(int i=0;i<2;i++){
                        await main.ExecuteScriptAsync("document.querySelectorAll('.rankTabs button')["+i+"].click()");
                        await app.CheckRank(i,i==0?"grade-narrow":"top-narrow");
                    }
                    await main.ExecuteScriptAsync("document.querySelector('.rankPlayer').click()");
                    await app.AwaitRank("!document.querySelector('#lookup').hidden&&document.querySelector('.hero input').value.length");
                    Console.WriteLine("PASS native boards, filtering, refresh, return, responsive layout and local search");
                    result=0;
                }catch(Exception ex){
                    Console.WriteLine(ex);
                }
                if(result!=0&&app.browser.CoreWebView2!=null)
                    using(var output=File.Create("rank-error.png"))await app.browser.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                app.Close();
            };
            Application.Run(app);
            return result;
        }
    }
}
class RankTest {
    [STAThread]static int Main(){Application.EnableVisualStyles();return Tutu.RunRankTest();}
}
