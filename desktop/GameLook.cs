using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;

// Only the trusted local UI may provide a snapshot. The game never gets a
// filesystem handle, a generic RPC bridge, or a route to the original images.
internal sealed class GameLook {
    public sealed class Snapshot {
        public string stamp {get;set;}
        public bool restore {get;set;}
        public string back {get;set;}
        public string table {get;set;}
        public bool rotate {get;set;}
        public int width {get;set;}
        public int height {get;set;}
        public Dictionary<string,string> sounds {get;set;}
    }
    const string Host="https://tutu-assets.invalid/";
    readonly string root=Host+Guid.NewGuid().ToString("N")+"/";
    readonly byte[] config;
    byte[] table;
    int frameWidth,frameHeight;
    string revision="";
    internal bool NeedsSize(int w,int h){
        return table!=null&&(frameWidth!=w||frameHeight!=h);
    }
    static byte[] Decode(string jpeg){
        if(String.IsNullOrEmpty(jpeg)||jpeg.Length>1800000)throw new InvalidDataException();
        var bytes=Convert.FromBase64String(jpeg);
        if(bytes.Length<4||bytes[0]!=255||bytes[1]!=216||bytes[bytes.Length-2]!=255||bytes[bytes.Length-1]!=217)
            throw new InvalidDataException();
        return bytes;
    }
    internal static async Task<int[]> Measure(CoreWebView2 web){
        if(!web.Source.StartsWith("https://tenhou.net/3/",StringComparison.Ordinal))return null;
        // Measure only the table background layer, excluding the WebView gutters and the sidebar.
        var size=await web.ExecuteScriptAsync(@"(()=>{
            const el=document.querySelector('div[style*=_bg9_1024x0768],div[style*=tutu-assets]');
            return el?[el.clientWidth,el.clientHeight]:null;
        })()");
        return new JavaScriptSerializer().Deserialize<int[]>(size);
    }
    internal async Task Resize(CoreWebView2 web,Snapshot asset){
        if(table==null||(!asset.rotate&&!NeedsSize(asset.width,asset.height))||Stamp!=asset.stamp)return;
        table=Decode(asset.table);
        frameWidth=asset.width;frameHeight=asset.height;
        revision="?frame="+frameWidth+"x"+frameHeight+(asset.rotate?"-"+Guid.NewGuid().ToString("N"):"");
        // Replace only our image layer. Preserve Tenhou's frame, overlays and controls.
        await web.ExecuteScriptAsync(@"(url=>{
          const layer=document.querySelector('div[style*=tutu-assets]');
          if(!layer||location.origin!=='https://tenhou.net'||localStorage.backgroundImage!==url)return;
          const value=layer.style.backgroundImage;
          if(value.includes(url))layer.style.backgroundImage=value.replace(/table\.jpg(?:\?frame=\d+x\d+(?:-[a-f0-9]+)?)?/,'table.jpg"+revision+@"');
        })('"+root+"table.jpg')");
    }
    readonly string prefs;
    internal bool TableRequested,ConfigRequested;
    internal readonly string Stamp;
    internal readonly bool Restore;
    internal string Summary {get{
        if(Restore)return "已恢复天凤设置";
        return (table==null?"":"桌布 · ")+"牌背"+(config==null?"":" · 语音包")+" 已写入";
    }}

    internal GameLook(Snapshot data){
        Stamp=data.stamp;
        Restore=data.restore;
        var json=new JavaScriptSerializer();
        if(Restore){prefs="{}";return;}
        if(!Regex.IsMatch(data.back??"",@"\A[0-9a-f]{6}\z"))throw new InvalidDataException();
        var values=new Dictionary<string,string>();
        values["msk"]=data.back=="000000"?null:data.back;
        if(data.table!=null){
            table=Decode(data.table);
            frameWidth=data.width;frameHeight=data.height;
            values["backgroundImage"]=root+"table.jpg";
        }
        if(data.sounds!=null&&data.sounds.Count>0){
            var se=new Dictionary<string,object>();
            foreach(var pair in data.sounds){
                Uri uri;
                if(!Regex.IsMatch(pair.Key,@"\A(?:1|[3-9]|1[01]|2[5-9]|3[0-6]|4[01])\z")||
                   String.IsNullOrEmpty(pair.Value)||pair.Value.Length>2048||
                   !Uri.TryCreate(pair.Value,UriKind.Absolute,out uri)||uri.Scheme!="https"||
                   uri.UserInfo!=""||uri.Host=="tutu-assets.invalid")throw new InvalidDataException();
                se.Add(pair.Key,new {url=uri.AbsoluteUri});
            }
            config=Encoding.UTF8.GetBytes(json.Serialize(new {ver=1,se}));
            values["se"]=root+"se.json";
        }
        prefs=json.Serialize(values);
    }

    // The official client reads these preferences while it loads. Track only
    // the three managed entries and preserve changes made in Tenhou itself.
    // Ordinary lobby or a supported private lobby, never replay/settings URLs.
    const string LobbySearch=@"(/^(?:\?L[1-7][0-9]{3})?$/.test(location.search))";
    const string Apply=@"(wanted=>{
      if(window!==top||location.origin!=='https://tenhou.net'||!/^\/3\/(?:index\.html)?$/.test(location.pathname)||!"+LobbySearch+@")return;
      const keys=['backgroundImage','msk','se'],backup='tutu.look.v1';
      const read=k=>localStorage.getItem(k);
      const write=(k,v)=>v===null?localStorage.removeItem(k):localStorage.setItem(k,v);
      const before=new Map([...keys,backup].map(k=>[k,read(k)]));
      try{
        const prior=JSON.parse(read(backup)||'{}'),next={},changes=[];
        for(const key of keys){
          const old=prior[key],value=read(key);
          const linked=old&&old.value===value&&(old.original===null||typeof old.original==='string');
          if(Object.hasOwn(wanted,key)){
            next[key]={value:wanted[key],original:linked?old.original:value};
            changes.push([key,wanted[key]]);
          }else if(linked)changes.push([key,old.original]);
        }
        write(backup,Object.keys(next).length?JSON.stringify(next):null);
        for(const [k,v] of changes)write(k,v);
        if(changes.some(([k,v])=>read(k)!==v))throw Error();
      }catch{
        for(const [k,v] of before)if(read(k)!==v)write(k,v);
      }
    })";
    internal async Task Install(CoreWebView2 web){
        if(!Restore){
            web.AddWebResourceRequestedFilter(Host+"*",CoreWebView2WebResourceContext.All);
            web.WebResourceRequested+=(sender,e)=>{
                byte[] body=null;
                string mime="text/plain";
                if(e.Request.Method=="GET"&&web.Source.StartsWith("https://tenhou.net/3/",StringComparison.Ordinal)){
                    if(table!=null&&(e.Request.Uri==root+"table.jpg"||e.Request.Uri==root+"table.jpg"+revision)){
                        TableRequested=true;body=table;mime="image/jpeg";
                    }else if(e.Request.Uri==root+"se.json"&&config!=null){
                        ConfigRequested=true;body=config;mime="application/json";
                    }
                }
                e.Response=web.Environment.CreateWebResourceResponse(new MemoryStream(body??new byte[0],false),
                    body==null?404:200,body==null?"Not Found":"OK","Content-Type: "+mime+
                    "\r\nAccess-Control-Allow-Origin: https://tenhou.net\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            };
        }
        await web.AddScriptToExecuteOnDocumentCreatedAsync(Apply+"("+prefs+");");
    }
    internal async Task<bool> Verify(CoreWebView2 web){
        var value=await web.ExecuteScriptAsync(@"(p=>location.origin==='https://tenhou.net'&&
           /^\/3\/(?:index\.html)?$/.test(location.pathname)&&"+LobbySearch+@"&&
           (Object.keys(p).length?Object.entries(p).every(([k,v])=>localStorage.getItem(k)===v):
           localStorage.getItem('tutu.look.v1')===null))("+prefs+")");
        return value=="true";
    }
}
