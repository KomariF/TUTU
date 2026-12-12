using System;
using System.IO;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Compile with the isolated port and staging directory in Test-Watch.ps1.
sealed partial class Tutu {
    internal static int RunWatchTest(){
        using(var app=new Tutu()){
            int result=1;
            app.ShowInTaskbar=false;
            app.Opacity=0;
            app.Shown+=async(s,e)=>{
                try{
                    for(int i=0;i<60;i++){
                        await Task.Delay(400);
                        if(app.browser.CoreWebView2!=null && await app.browser.ExecuteScriptAsync("typeof leaveLobby==='function'")=="true")break;
                    }
                    var web=app.browser.CoreWebView2;
                    await web.ExecuteScriptAsync("document.querySelector('#watchNav').click()");
                    for(int i=0;i<45;i++){
                        await Task.Delay(400);
                        if(await web.ExecuteScriptAsync("!!document.querySelector('.wg-row')")=="true")break;
                    }
                    Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('#wg-title').innerText"));
                    using(var output=File.Create("lobby.png"))await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                    if(await web.ExecuteScriptAsync("!!document.querySelector('.wg-row')")!="true")throw new Exception("No live tables");
                    await web.ExecuteScriptAsync("document.querySelector('#wg-config').click();document.querySelector('#wg-tray').click();document.querySelector('#close').click()");
                    await Task.Delay(500);
                    if(!app.toTray||!app.trayIcon.Visible)throw new Exception("Tray disabled");
                    app.WindowState=FormWindowState.Minimized;
                    await Task.Delay(500);
                    if(app.Visible)throw new Exception("Tray minimize");
                    app.RestoreApp();
                    await Task.Delay(400);
                    await web.ExecuteScriptAsync("document.querySelector('#wg-config').click();document.querySelector('#wg-tray').click();document.querySelector('#close').click()");
                    Console.WriteLine(await web.ExecuteScriptAsync("(()=>{document.querySelector('#wg-format').value='半庄';document.querySelector('#wg-format').dispatchEvent(new Event('change'));document.querySelector('#wg-pages button:last-child')?.click();const rows=[...document.querySelectorAll('.wg-row')];const long=rows.filter(x=>x.innerText.includes('四麻半庄'));const selected=long[Math.floor(long.length*0.30)]||rows[Math.floor(rows.length/2)];selected.querySelector('.wg-join button').click();return selected.dataset.game})()"));
                    await Task.Delay(1000);
                    var window=app.spectator;
                    if(window==null)throw new Exception("No spectator window");
                    window.Opacity=0; window.ShowInTaskbar=false;
                    var view=(WebView2)window.Controls[0];
                    for(int i=0;i<24&&view.CoreWebView2==null;i++)await Task.Delay(400);
                    var player=view.CoreWebView2;
                    player.IsMuted=true;
                    Console.WriteLine(player.Source);
                    if(player.Settings.IsWebMessageEnabled||player.Settings.AreHostObjectsAllowed)throw new Exception("Bridge not isolated");
                    await Task.Delay(9500);
                    string xy=await player.ExecuteScriptAsync("(()=>{const el=[...document.querySelectorAll('*')].find(e=>e.children.length===0&&e.textContent.trim()==='OK'&&e.offsetWidth);if(!el)return '';const r=el.getBoundingClientRect();return Math.round(r.x+r.width/2)+','+Math.round(r.y+r.height/2)})()");
                    if(xy.Contains(",")){
                        var coords=xy.Trim('"').Split(',');
                        foreach(string a in new[]{"mousePressed","mouseReleased"})
                            await player.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent","{\"type\":\""+a+"\",\"x\":"+int.Parse(coords[0])+",\"y\":"+int.Parse(coords[1])+",\"button\":\"left\",\"clickCount\":1}");
                    }
                    await Task.Delay(8000);
                    using(var output=File.Create("game.png"))await player.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                    Console.WriteLine(await player.ExecuteScriptAsync("document.body.innerText.slice(0,130)"));
                    await Task.Delay(5000);
                    using(var output=File.Create("game2.png"))await player.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
                    var menu=(ToolStrip)window.Controls[2];
                    var box=(ToolStripComboBox)menu.Items[1];
                    box.SelectedIndex=1;
                    await Task.Delay(1800);
                    if(!player.Source.EndsWith("&tw=1"))throw new Exception("Seat");
                    menu.Items[2].PerformClick();
                    await Task.Delay(600);
                    if(await web.ExecuteScriptAsync("document.querySelector('#lookup').hidden")!="false")throw new Exception("Player lookup");
                    menu.Items[4].PerformClick();
                    await Task.Delay(500);
                    if(await web.ExecuteScriptAsync("document.querySelector('#lobby').hidden")!="false")throw new Exception("Back to lobby");
                    Console.WriteLine("PASS: tray, player, isolation, seats, history");
                    result=0;
                }catch(Exception error){Console.WriteLine(error);}
                finally{app.Close();}
            };
            Application.Run(app);
            return result;
        }
    }
}
class WatchTest {
    [STAThread]static int Main(){
        Application.EnableVisualStyles();
        return Tutu.RunWatchTest();
    }
}
