using System;
using System.IO;
using System.Threading;
using System.Windows.Forms;

// MSI invokes this only after an explicit, committed per-user uninstall.
// No directory, filename or wildcard is accepted from the command line.
internal static class Cleanup {
    static readonly string[] folders={"Profile","GameProfiles","WatchProfile","ReplayProfile","RankProfile","MiaiProfile","cache","Updates"};
    static readonly string[] suffixes={"","-wal","-shm","-journal"};

    static FileAttributes Attributes(string path){
        try{return File.GetAttributes(path);}
        catch(FileNotFoundException){return 0;}
        catch(DirectoryNotFoundException){return 0;}
    }
    static void Check(FileAttributes flags){
        if((flags&FileAttributes.ReparsePoint)!=0)throw new IOException("Link skipped");
    }
    static void RemoveEntry(string path,bool? directory){
        var flags=Attributes(path);
        if(flags==0)return;
        Check(flags);
        bool folder=(flags&FileAttributes.Directory)!=0;
        if(directory.HasValue&&folder!=directory.Value)throw new IOException("Unexpected entry");
        if(folder){
            foreach(string entry in Directory.GetFileSystemEntries(path))RemoveEntry(entry,null);
            Directory.Delete(path,false);
        }else{
            if((flags&FileAttributes.ReadOnly)!=0)File.SetAttributes(path,FileAttributes.Normal);
            File.Delete(path);
        }
    }
    static void IfEmpty(string path){
        if(Directory.Exists(path)&&Directory.GetFileSystemEntries(path).Length==0)Directory.Delete(path,false);
    }
    internal static bool Run(string local,bool purge){
        if(!purge)return true;
        if(String.IsNullOrEmpty(local)||!Path.IsPathRooted(local))return false;
        var parent=Path.Combine(Path.GetFullPath(local),"TuTuTenhou");
        var data=Path.Combine(parent,"Data");
        try{
            Check(Attributes(parent));Check(Attributes(data));
            bool ok=true;
            foreach(var name in folders){
                try{RemoveEntry(Path.Combine(data,name),true);}
                catch(IOException){ok=false;}catch(UnauthorizedAccessException){ok=false;}
            }
            foreach(var suffix in suffixes){
                try{RemoveEntry(Path.Combine(data,"replays.sqlite"+suffix),false);}
                catch(IOException){ok=false;}catch(UnauthorizedAccessException){ok=false;}
            }
            IfEmpty(data);IfEmpty(parent);
            return ok;
        }catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}
    }

    [STAThread] static int Main(string[] args){
        if(args.Length!=1||args[0]!="PURGE")return 0;
        var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        using(var mutex=new Mutex(false,@"Local\TuTuTenhou.100")){
            bool acquired;
            try{acquired=mutex.WaitOne(6000);}catch(AbandonedMutexException){acquired=true;}
            if(acquired){
                try{
                    for(int attempt=0;attempt<6;attempt++){
                        if(Run(local,true))return 0;
                        Thread.Sleep(500);
                    }
                }finally{mutex.ReleaseMutex();}
            }
        }
        if(Environment.UserInteractive)MessageBox.Show("兔兔已卸载。部分数据仍被占用或不能安全删除，请检查当前用户的 %LOCALAPPDATA%\\TuTuTenhou\\Data。","个人数据清理未完成",MessageBoxButtons.OK,MessageBoxIcon.Warning);
        return 1;
    }
}
