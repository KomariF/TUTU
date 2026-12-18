using System;
using System.Diagnostics;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Threading;
using Microsoft.Win32;
using System.Runtime.InteropServices;

internal static class Removal {
    const string Key=@"HKEY_CURRENT_USER\Software\TuTuTenhou";
    const string Upgrade="{90C4993F-FC69-462C-8DE8-79323AD51126}";
    [DllImport("msi.dll",CharSet=CharSet.Unicode)]
    static extern uint MsiEnumRelatedProducts(string id,int reserved,int index,System.Text.StringBuilder code);
    static string InstalledProduct(){
        string path=Registry.GetValue(Key,"InstallDir","") as string;
        var root=AppDomain.CurrentDomain.BaseDirectory;
        if(String.IsNullOrEmpty(path)||!String.Equals(Path.GetFullPath(path).TrimEnd('\\'),root.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase))return null;
        string product=Registry.GetValue(Key,"ProductCode","") as string;
        var code=new System.Text.StringBuilder(39);
        for(int i=0;MsiEnumRelatedProducts(Upgrade,0,i,code)==0;i++)
            if(String.Equals(product,code.ToString(),StringComparison.OrdinalIgnoreCase))return code.ToString();
        return null;
    }
    internal static Form Dialog(bool installed){
        var form=new Form{Text="卸载兔兔",Font=new Font("Microsoft YaHei UI",10f),
            FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false,
            StartPosition=FormStartPosition.CenterScreen,AutoScaleMode=AutoScaleMode.Dpi,
            BackColor=Color.FromArgb(24,24,29),ForeColor=Color.WhiteSmoke,ClientSize=new Size(498,318)};
        form.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var gold=Color.FromArgb(241,209,150);
        var sub=Color.FromArgb(196,193,200);
        var title=new Label{Text="卸载兔兔",Font=new Font(form.Font.FontFamily,16,FontStyle.Bold),ForeColor=gold,AutoSize=true,Location=new Point(21,17)};
        var intro=new Label{Text=installed?"将移除兔兔和快捷方式。请选择如何处理本机数据。":"免安装版预览 · 未检测到此目录的安装记录，无法卸载。",ForeColor=sub,AutoSize=true,Location=new Point(24,60)};
        var keep=new RadioButton{Name="keep",Text="保留个人数据（推荐）",Checked=true,AutoSize=true,Location=new Point(27,100)};
        var keepInfo=new Label{Text="保留牌谱、笔记、设置和登录档案，重装后继续使用。",AutoSize=true,ForeColor=sub,Location=new Point(47,131)};
        var purge=new RadioButton{Name="purge",Text="同时删除这台电脑上当前用户的兔兔数据",AutoSize=true,Location=new Point(27,168)};
        var warning=new Label{Text="所有昵称的本地牌谱、笔记、收藏、登录和缓存将永久删除。\n请先妥善保管引继码。原图、原音频及天凤账号不受影响。",ForeColor=sub,Location=new Point(47,199),Size=new Size(444,52)};
        var cancel=new Button{Text="取消",Location=new Point(252,265),Size=new Size(90,34),DialogResult=DialogResult.Cancel,FlatStyle=FlatStyle.Flat};
        var go=new Button{Name="confirm",Text="卸载兔兔",Location=new Point(354,265),Size=new Size(118,34),Enabled=installed,FlatStyle=FlatStyle.Flat,ForeColor=Color.FromArgb(32,28,22),BackColor=gold};
        go.FlatAppearance.BorderSize=0;
        purge.CheckedChanged+=(s,e)=>{
            go.Text=purge.Checked?"卸载并删除":"卸载兔兔";
            warning.ForeColor=purge.Checked?Color.Salmon:sub;
            go.BackColor=purge.Checked?Color.Salmon:gold;
        };
        go.Click+=(s,e)=>{
            if(purge.Checked&&MessageBox.Show(form,"确认永久删除当前 Windows 用户的全部兔兔档案？\n本机笔记和登录信息无法恢复。请确认已保管引继码。","最后确认",
               MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
            form.DialogResult=purge.Checked?DialogResult.Yes:DialogResult.OK;
        };
        form.Controls.AddRange(new Control[]{title,intro,keep,keepInfo,purge,warning,cancel,go});
        form.CancelButton=cancel;form.AcceptButton=cancel;
        return form;
    }
    internal static ProcessStartInfo Choose(IWin32Window owner){
        try{
            string product=InstalledProduct();
            using(var dialog=Dialog(product!=null)){
                var result=dialog.ShowDialog(owner);
                if(product==null||(result!=DialogResult.OK&&result!=DialogResult.Yes))return null;
                string choice=result==DialogResult.Yes?"PURGE":"KEEP";
                return new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"msiexec.exe"),
                    "/x "+product+" /passive /norestart INSTALLFOLDER=\""+AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\')+"\" TUTUCHOICE="+choice){UseShellExecute=false,WorkingDirectory=Environment.SystemDirectory};
            }
        }catch(Exception e){MessageBox.Show(owner,e.Message,"无法启动卸载");return null;}
    }
    internal static void Launch(ProcessStartInfo command){
        if(command==null)return;
        try{using(var process=Process.Start(command)){}}
        catch(Exception e){MessageBox.Show(e.Message,"无法启动卸载");}
    }
#if UNINSTALL
    [STAThread] static void Main(){
        Application.EnableVisualStyles();
        using(var single=new Mutex(false,@"Local\TuTuTenhou.100")){
            try{if(!single.WaitOne(0)){MessageBox.Show("请先退出兔兔，或从「我的 → 关于兔兔」发起卸载。","卸载兔兔");return;}}
            catch(AbandonedMutexException){}
            try{Launch(Choose(null));}finally{single.ReleaseMutex();}
        }
    }
#endif
}
