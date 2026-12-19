using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;

[assembly: AssemblyTitle("兔兔 · 安装向导")]
[assembly: AssemblyProduct("兔兔")]
[assembly: AssemblyVersion("1.8.0.0")]

class Installer {
    const string Key = @"HKEY_CURRENT_USER\Software\TuTuTenhou";
    const string BuildVersion = "1.8.0";
    const long MB = 1048576;
    const long Required = 160 * MB;
    readonly string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    readonly Window window;
    readonly TextBox location;
    readonly Button primary;
    bool busy, done;
    bool restartAfterUpgrade;
    string installed;
    T Get<T>(string name) where T:class { return (T)window.FindName(name); }
    static Stream Resource(string name) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(name); }

    [STAThread]
    static void Main() {
        try {
            var app = new Application();
            var setup = new Installer();
            app.Run(setup.window);
        } catch (Exception ex) { MessageBox.Show(ex.GetBaseException().Message,"兔兔 · 无法打开安装向导"); }
    }

    public Installer() {
        using (var stream = Resource("UI")) window = (Window)XamlReader.Load(stream);
        var bounds = SystemParameters.WorkArea;
        double scale = Math.Min(1, Math.Min((bounds.Width-24)/864,(bounds.Height-24)/520));
        window.Width = 864*scale; window.Height = 520*scale;
        using (var stream = Resource("Hero")) if (stream != null) {
            var bitmap = new BitmapImage();
            bitmap.BeginInit(); bitmap.CacheOption=BitmapCacheOption.OnLoad;
            bitmap.DecodePixelWidth=1290; bitmap.StreamSource=stream; bitmap.EndInit(); bitmap.Freeze();
            Get<Image>("Art").Source=bitmap;
        }
        Get<Grid>("DragArea").MouseLeftButtonDown += (s,e)=>{ if(e.LeftButton==MouseButtonState.Pressed) window.DragMove(); };
        Get<Button>("Minimize").Click += (s,e)=>window.WindowState=WindowState.Minimized;
        Get<Button>("Exit").Click += (s,e)=>window.Close();
        window.Closing += (s,e)=>{ if(busy)e.Cancel=true; };
        window.PreviewKeyDown += (s,e)=>{ if(e.Key==System.Windows.Input.Key.Escape&&!busy)window.Close(); };
        primary=Get<Button>("Install");
        primary.Click += (s,e)=>Start();
        location=Get<TextBox>("Location");
        string fallback = Path.Combine(local,"Programs","TuTuTenhou");
        installed = Registry.GetValue(Key,"InstallDir",fallback) as string ?? fallback;
        string version = Registry.GetValue(Key,"Version","") as string;
        location.TextChanged += (s,e)=>UpdateSpace();
        location.Text=installed;
        location.LostFocus += (s,e)=>location.ScrollToEnd();
        Get<Button>("Browse").Click += (s,e)=>{
            try {
                string folder = FolderPicker.Select(window, location.Text);
                if (folder==null)return;
                if (!string.Equals(Path.GetFileName(folder.TrimEnd('\\')),"TuTuTenhou",StringComparison.OrdinalIgnoreCase)
                    && !File.Exists(Path.Combine(folder,"Tutu.exe"))) folder=Path.Combine(folder,"TuTuTenhou");
                location.Text=folder; location.ScrollToEnd();
            } catch(Exception ex){ Alert(ex.Message); }
        };
        if (File.Exists(Path.Combine(installed,"Tutu.exe")) && !String.IsNullOrEmpty(version)) {
            if(version==BuildVersion) Get<TextBlock>("ActionLabel").Text="重新安装";
            else Get<TextBlock>("ActionLabel").Text="立即更新";
            string[] args=Environment.GetCommandLineArgs();
            int pid;Version previous;
            if(args.Length==3 && args[1]=="--apply-update" && Int32.TryParse(args[2],out pid) && pid>0 &&
                Version.TryParse(version,out previous) && previous<new Version(BuildVersion)){
                window.ContentRendered+=async (s,e)=>{
                    if(busy||done)return;
                    ShowBusy(true);
                    ShowProgress(0,"正在等待兔兔退出…");
                    Get<TextBlock>("ProgressPath").Text=installed;
                    bool exited=await Task.Run(()=>{
                        try{using(var process=Process.GetProcessById(pid))return process.WaitForExit(15000);}
                        catch(ArgumentException){return true;}
                        catch(InvalidOperationException){return true;}
                        catch(Win32Exception){return false;}
                    });
                    ShowBusy(false);
                    if(!exited){Alert("请关闭正在运行的兔兔，再点击立即更新。");return;}
                    restartAfterUpgrade=true;
                    Start();
                };
            }
        }
    }

    void Alert(string text) { MessageBox.Show(window,text,"兔兔 · 安装向导",MessageBoxButton.OK,MessageBoxImage.Information); }
    public static string Validate(string text, out long space) {
        space=0;
        text=text.Trim().TrimEnd('\\','/');
        if(text.Length<4 || text.Length>210 || text[1]!=':' || (text[2]!='\\'&&text[2]!='/') || !Char.IsLetter(text[0]))
            throw new ArgumentException(@"请选择本机文件夹，例如 D:\Games\TuTuTenhou");
        string path=Path.GetFullPath(text);
        if(path==Path.GetPathRoot(path) || path.Length>210 || path.Substring(2).IndexOfAny(new[]{'*','?','"',':','<','>','|'})>=0
            || path.Split('\\').Any(part=>part.EndsWith(".")||part.EndsWith(" ")))
            throw new ArgumentException("请选择有效的安装目录。");
        var drive=new DriveInfo(Path.GetPathRoot(path));
        if(!drive.IsReady || (drive.DriveType!=DriveType.Fixed && drive.DriveType!=DriveType.Removable))
            throw new ArgumentException("请选择可用的本地磁盘。");
        space=drive.AvailableFreeSpace;
        if (space<Required) throw new IOException("磁盘空间不足，请选择至少有 160 MB 可用空间的磁盘。");
        if (File.Exists(path)) throw new IOException("该位置已被文件占用，请更换目录。");
        return path;
    }

    void UpdateSpace() {
        var hint=Get<TextBlock>("Space");
        try {
            long bytes;
            string path=Validate(location.Text,out bytes);
            hint.Text=String.Format("安装预留 160 MB     ·     {0} 盘可用 {1:N1} GB",path.Substring(0,1).ToUpperInvariant(),bytes/(1024.0*MB));
            hint.Foreground=new SolidColorBrush(Color.FromRgb(209,206,231));
            primary.IsEnabled=true;
        } catch(Exception ex){
            hint.Text=ex.Message;
            hint.Foreground=Brushes.LightSalmon;
            primary.IsEnabled=false;
        }
    }

    void ShowBusy(bool state) {
        busy=state;
        Get<Button>("Exit").IsEnabled=!state;
        Get<Grid>("Options").Visibility=primary.Visibility=state?Visibility.Collapsed:Visibility.Visible;
        Get<Grid>("ProgressArea").Visibility=state?Visibility.Visible:Visibility.Collapsed;
    }
    public void ShowProgress(int n, string phase) {
        Get<TextBlock>("Phase").Text=phase;
        Get<TextBlock>("Percent").Text=n+"%";
        Get<Border>("Fill").Width=780*n/100.0;
    }
    public void Finish(string path,string title) {
        installed=path; done=true;
        ShowBusy(false);
        Get<Grid>("Options").Visibility=Visibility.Collapsed;
        Get<Grid>("Result").Visibility=Visibility.Visible;
        Get<TextBlock>("ResultTitle").Text=title;
        Get<TextBlock>("ResultText").Text=path;
        Get<TextBlock>("ActionLabel").Text="启动兔兔";
        primary.IsEnabled=true;
    }
    async void Start() {
        if(busy)return;
        try {
            if(done){
                Process.Start(new ProcessStartInfo(Path.Combine(installed,"Tutu.exe")){WorkingDirectory=installed});
                window.Close();return;
            }
            long space;
            string path=Validate(location.Text,out space);
            if(Directory.Exists(path)&&Directory.EnumerateFileSystemEntries(path).Any()&&
                !(string.Equals(path,installed.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase)&&
                File.Exists(Path.Combine(path,"Tutu.exe"))&&Registry.GetValue(Key,"Version",null)!=null)){
                Alert("此文件夹已有其他文件。请使用空目录，或点击「浏览」选择上级文件夹。");return;
            }
            if(Process.GetProcessesByName("Tutu").Length>0){ Alert("请先退出正在运行的兔兔，再继续安装。");return; }
            if(new DriveInfo(Path.GetPathRoot(Path.GetTempPath())).AvailableFreeSpace<200*MB){Alert("系统临时目录空间不足，请预留至少 200 MB。");return;}
            var parent=new DirectoryInfo(path);
            while(parent!=null&&!parent.Exists)parent=parent.Parent;
            if(parent==null)throw new DirectoryNotFoundException();
            using(var probe=new FileStream(Path.Combine(parent.FullName,Path.GetRandomFileName()),FileMode.CreateNew,
                FileAccess.Write,FileShare.None,4096,FileOptions.DeleteOnClose)){}
            ShowBusy(true);
            Get<TextBlock>("ProgressPath").Text=path;
            ShowProgress(0,"正在准备安装文件…");
            var progress=new Progress<int>(n=>{if(busy)ShowProgress(n,n<20?"正在准备安装文件…":n<94?"正在安装兔兔…":"正在完成安装…");});
            await Task.Run(()=>RunPackage(path,progress));
            string actual=Registry.GetValue(Key,"InstallDir","") as string;
            if(String.IsNullOrEmpty(actual)||!File.Exists(Path.Combine(actual,"Tutu.exe"))||
                !String.Equals(path,actual.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase))
                throw new IOException("安装位置未通过核对，请检查 Windows 已安装的应用。");
            ShowProgress(100,"安装完成");
            await Task.Delay(350);
            Finish(path,"安装完成");
            if(restartAfterUpgrade)Start();
        } catch(Exception ex){
            if(!done)ShowBusy(false);
            Alert(ex is UnauthorizedAccessException?"该目录没有写入权限，请选择个人文件夹或其他可写目录。":ex.Message);
        }
    }

    public static void RunPackage(string path,IProgress<int> progress) {
        string temp=Path.Combine(Path.GetTempPath(),"Tutu-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        string package=Path.Combine(temp,"TuTu-1.8.0-x64.msi");
        try {
            using(var source=Resource("Package"))
            using(var output=new FileStream(package,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                byte[] buffer=new byte[1024*1024];
                int bytes;
                while((bytes=source.Read(buffer,0,buffer.Length))>0){
                    output.Write(buffer,0,bytes);
                    progress.Report((int)(source.Position*20/source.Length));
                }
            }
            new MsiSession().Install(package,path,progress);
        } finally {
            try{File.Delete(package); Directory.Delete(temp);}catch(IOException){}catch(UnauthorizedAccessException){}
        }
    }
}

class MsiSession {
    delegate int Handler(IntPtr ctx,uint type,uint record);
    [DllImport("msi.dll")] static extern uint MsiSetInternalUI(uint level,IntPtr owner);
    [DllImport("msi.dll")] static extern uint MsiSetExternalUIRecord(Handler handler,uint flags,IntPtr ctx,out IntPtr old);
    [DllImport("msi.dll")] static extern int MsiRecordGetInteger(uint record,uint field);
    [DllImport("msi.dll",CharSet=CharSet.Unicode)] static extern uint MsiInstallProduct(string file,string args);
    int total,position,last=20,pass,action;
    IProgress<int> progress;
    int Event(IntPtr ctx,uint type,uint rec) {
        int kind=(int)(type>>24);
        if(kind==8)action=0;
        if(kind==9)position+=action;
        if(kind==10){
            int opcode=MsiRecordGetInteger(rec,1),ticks=MsiRecordGetInteger(rec,2);
            switch(opcode){
                case 0: total=ticks;position=0;action=0;pass++;break;
                case 1: action=MsiRecordGetInteger(rec,3)==1?ticks:0;break;
                case 2: position+=ticks;break;
                case 3: total+=ticks;break;
            }
        }
        if(total>0){
            int n=(pass<=1?20:32)+(int)(Math.Min(1.0,Math.Max(0,position/(double)total))*(pass<=1?12:65));
            if(n>last){last=n;progress.Report(n);}
        }
        return 1;
    }
    public void Install(string file,string folder,IProgress<int> sink) {
        progress=sink;
        Handler callback=Event;
        uint old=MsiSetInternalUI(2,IntPtr.Zero);
        IntPtr previous;
        MsiSetExternalUIRecord(callback,0x700,IntPtr.Zero,out previous);
        try {
            string args="INSTALLFOLDER=\""+folder+"\" REBOOT=ReallySuppress";
            uint rc=MsiInstallProduct(file,args);
            if(rc!=0&&rc!=3010)throw new Exception("Windows Installer 返回 "+rc+"。"+new Win32Exception((int)rc).Message);
        } finally {
            MsiSetExternalUIRecord(null,0,IntPtr.Zero,out previous);
            MsiSetInternalUI(old,IntPtr.Zero);GC.KeepAlive(callback);
        }
    }
}

static class FolderPicker {
    [ComImport,Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")]
    class FileOpenDialog {}
    [ComImport,Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFileDialog {
        [PreserveSig] int Show(IntPtr hwnd);
        void SetFileTypes();void SetFileTypeIndex();void GetFileTypeIndex();void Advise();void Unadvise();
        void SetOptions(uint flags);void GetOptions(out uint flags);
        void SetDefaultFolder(IShellItem item);void SetFolder(IShellItem item);
        void GetFolder();void GetCurrentSelection();void SetFileName();void GetFileName();
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)]string title);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)]string label);
        void SetFileNameLabel();void GetResult(out IShellItem item);
    }
    [ComImport,Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem {
        void BindToHandler();void GetParent();
        void GetDisplayName(uint type,[MarshalAs(UnmanagedType.LPWStr)]out string path);
    }
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern int SHCreateItemFromParsingName(string path,IntPtr ctx,ref Guid id,out IShellItem item);
    public static string Select(Window owner,string current) {
        var dialog=(IFileDialog)new FileOpenDialog();
        try{
            uint flags;dialog.GetOptions(out flags);
            dialog.SetOptions(flags|0x20|0x40|0x800|0x02000000);
            dialog.SetTitle("选择安装目录 · 将自动添加 TuTuTenhou 子文件夹");
            dialog.SetOkButtonLabel("选择文件夹");
            Guid iid=typeof(IShellItem).GUID;
            IShellItem start;
            string path=Directory.Exists(current)?current:Path.GetDirectoryName(current);
            if(Directory.Exists(path)&&SHCreateItemFromParsingName(path,IntPtr.Zero,ref iid,out start)==0){
                dialog.SetFolder(start);Marshal.ReleaseComObject(start);
            }
            int rc=dialog.Show(new WindowInteropHelper(owner).Handle);
            if(rc==unchecked((int)0x800704C7))return null;
            Marshal.ThrowExceptionForHR(rc);
            IShellItem result;dialog.GetResult(out result);
            result.GetDisplayName(0x80058000,out path);Marshal.ReleaseComObject(result);
            return path;
        } finally {Marshal.ReleaseComObject(dialog);}
    }
}
