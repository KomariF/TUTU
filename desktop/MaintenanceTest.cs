using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

sealed partial class Tutu {
    internal static void TestCaption(){
        using(var host=new Tutu{Opacity=0,ShowInTaskbar=false}){
            host.Shown-=host.Start;
            host.Show();
            Application.DoEvents();
            using(var button=new CaptionUpdate(host){Opacity=0}){
                foreach(var state in new[]{"quiet","available","download","ready"}){
                    host.Width=state=="quiet"?850:680;
                    host.percent=32;
                    button.Align();button.SetState(state);
                    Application.DoEvents();
                    var origin=host.PointToScreen(Point.Empty);
                    var gap=origin.X+host.ClientSize.Width-button.Right;
                    Console.WriteLine("{0} gap {1}, size {2}, offset {3}",state,gap,button.Size,origin.Y-button.Bottom);
                    if(!button.Visible||button.Bottom>origin.Y||button.Top<host.Top||gap<80||
                       button.Height!=button.Width||button.Width<16||button.Width>SystemInformation.CaptionHeight+5)
                        throw new Exception("Caption bounds");
                    using(var bmp=new Bitmap(button.Width,button.Height)){
                        button.DrawToBitmap(bmp,button.ClientRectangle);
                        bmp.Save(state+".png");
                    }
                }
                host.WindowState=FormWindowState.Minimized;
                button.Align();
                if(button.Visible)throw new Exception("Not hidden");
            }
            host.Close();
        }
    }
}
class MaintenanceTest {
    static void Must(bool test){if(!test)throw new Exception("Removal test failed");}
    [STAThread] static int Main(){
        Application.EnableVisualStyles();
        try{
            var root=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"sandbox-"+Guid.NewGuid().ToString("N"));
            var data=Path.Combine(root,"TuTuTenhou","Data");
            var profile=Directory.CreateDirectory(Path.Combine(data,"GameProfiles","fake","Default")).FullName;
            var cookies=Path.Combine(profile,"Cookies");
            var logs=Path.Combine(data,"replays.sqlite");
            var other=Path.Combine(data,"unrelated.jpg");
            foreach(string path in new[]{cookies,logs,logs+"-wal",other})File.WriteAllText(path,"fixture");
            File.SetAttributes(cookies,FileAttributes.ReadOnly);
            Must(Cleanup.Run(root,false)&&File.Exists(cookies)&&File.Exists(logs));
            using(var handle=File.Open(logs,FileMode.Open,FileAccess.Read,FileShare.None)){
                Must(!Cleanup.Run(root,true)&&File.Exists(logs));
            }
            Must(Cleanup.Run(root,true)&&!File.Exists(cookies)&&!File.Exists(logs)&&!File.Exists(logs+"-wal")&&File.Exists(other));
            using(var portable=Removal.Dialog(false))Must(!portable.Controls["confirm"].Enabled);
            using(var dialog=Removal.Dialog(true)){
                var keep=(RadioButton)dialog.Controls["keep"];
                Must(keep.Checked&&dialog.AcceptButton==dialog.CancelButton);
                dialog.Opacity=0;dialog.ShowInTaskbar=false;dialog.Show();
                Application.DoEvents();
                using(var bmp=new Bitmap(dialog.Width,dialog.Height)){
                    dialog.DrawToBitmap(bmp,new Rectangle(Point.Empty,dialog.Size));
                    bmp.Save("removal.png");
                }
                ((RadioButton)dialog.Controls["purge"]).Checked=true;
                Must(!keep.Checked&&dialog.Controls["confirm"].Text=="卸载并删除");
                dialog.Close();
            }
            Console.WriteLine("PASS keep, purge, locked file retry, unrelated file preserved, uninstall preview");
            Tutu.TestCaption();
            Console.WriteLine("PASS caption");
            return 0;
        }catch(Exception e){Console.WriteLine(e);return 1;}
    }
}
