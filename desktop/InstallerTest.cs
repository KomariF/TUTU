using System;
using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Media;
using System.Windows.Controls;
using System.Windows.Media.Imaging;
class InstallerTest {
    [STAThread] static int Main(string[] args) {
        try {
            var app = new Application();
            var setup=new Installer();
            var w=(Window)typeof(Installer).GetField("window",BindingFlags.NonPublic|BindingFlags.Instance).GetValue(setup);
            var input=(TextBox)w.FindName("Location");
            var action=(Button)w.FindName("Install");
            var ui=(FrameworkElement)w.FindName("Frame");
            long free;
            foreach(string x in new []{@"D:\",@"C:\bad|path","wrong","",@"C:\..\", @"C:\path\file:stream"}){
                bool rejected=false;
                try{ Installer.Validate(x,out free); }catch {rejected=true;}
                if(!rejected)throw new Exception("Accepted "+x);
            }
            var folder=Path.GetFullPath(@"build\test3\中文路径 兔兔");
            Console.WriteLine(Installer.Validate(folder,out free));
            input.Text=@"D:\Games\兔兔\TuTuTenhou";
            if(!action.IsEnabled)input.Text=folder;
            Save(ui,"start");
            typeof(Installer).GetMethod("ShowBusy",BindingFlags.NonPublic|BindingFlags.Instance).Invoke(setup,new object[]{true});
            ((TextBlock)w.FindName("ProgressPath")).Text=input.Text;
            setup.ShowProgress(63,"正在安装兔兔…");
            Save(ui,"progress");
            setup.Finish(input.Text,"安装完成");
            Save(ui,"finish");
            Console.WriteLine("Preview and path tests passed");
            return 0;
        }catch(Exception e){Console.WriteLine(e);return 1;}
    }
    static void Save(FrameworkElement root,string file) {
        var size=new Size(864,520);
        root.Measure(size);root.Arrange(new Rect(size));root.UpdateLayout();
        var bmp=new RenderTargetBitmap(864,520,96,96,PixelFormats.Pbgra32);
        bmp.Render(root);
        var encoder=new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bmp));
        using(var f=File.Create("build/"+file+".png"))encoder.Save(f);
    }
}
