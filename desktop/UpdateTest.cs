using System;
using System.IO;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

class UpdateTest {
    static void Must(bool ok) { if(!ok)throw new Exception("Test failed"); }
    static void Reject(Action a) {
        try{a();}catch(InvalidDataException){return;}
        throw new Exception("Unexpected acceptance");
    }
    static int Main(string[] args) {
        try {
            var current=new Version(1,2,0,0);
            var asset=new UpdatePackage.Asset {name="TuTu-Setup-1.2.1-x64.exe",size=3,
              state="uploaded",digest="sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
              browser_download_url="https://github.com/KomariF/TUTU/releases/download/v1.2.1/TuTu-Setup-1.2.1-x64.exe"};
            var item=new UpdatePackage.Release {tag_name="v1.2.1",assets=new[]{asset}};
            Func<string> json=()=>new JavaScriptSerializer().Serialize(item);
            var valid=UpdatePackage.Parse(json(),current);
            Must(valid.Number=="1.2.1"&&valid.Notes=="");
            item.body="  本次更新\n- 复制链接  ";
            Must(UpdatePackage.Parse(json(),current).Notes=="本次更新\n- 复制链接");
            item.body=new string('x',5000);
            Must(UpdatePackage.Parse(json(),current).Notes.Length==4001);
            valid.Verify(new MemoryStream(new byte[]{97,98,99}));
            Reject(()=>valid.Verify(new MemoryStream(new byte[]{97,98,100})));
            Reject(()=>valid.Verify(new MemoryStream(new byte[]{1})));
            Must(UpdatePackage.Parse(json(),new Version(1,2,1,0))==null);
            Must(UpdatePackage.Parse(json(),new Version(1,3,0,0))==null);
            item.prerelease=true;Reject(()=>UpdatePackage.Parse(json(),current));item.prerelease=false;
            item.draft=true;Reject(()=>UpdatePackage.Parse(json(),current));item.draft=false;
            var url=asset.browser_download_url;
            asset.browser_download_url="https://example.org/invalid.exe";Reject(()=>UpdatePackage.Parse(json(),current));
            asset.browser_download_url=url;asset.digest=null;Reject(()=>UpdatePackage.Parse(json(),current));
            Console.WriteLine("Version, digest and origin tests passed");
            if(args.Length>0&&args[0]=="--live")Live().GetAwaiter().GetResult();
            return 0;
        } catch(Exception e) { Console.WriteLine(e); return 1; }
    }
    static async Task Live(){
        ServicePointManager.SecurityProtocol|=SecurityProtocolType.Tls12;
        using(var client=UpdatePackage.Client())
        using(var timeout=new CancellationTokenSource(TimeSpan.FromMinutes(3))){
            var package=await UpdatePackage.Latest(client,new Version(1,0,0,0),timeout.Token);
            Console.WriteLine("GitHub "+package.Number+" "+package.Hash);
            var dest=Path.Combine("build","verified-"+Guid.NewGuid().ToString("N")+".tmp");
            try{
                await package.Download(client,dest,new Progress<int>(),timeout.Token);
                using(var file=File.OpenRead(dest))package.Verify(file);
                Console.WriteLine("Download verified: "+package.Size+" bytes");
            }finally{File.Delete(dest);}
        }
    }
}
