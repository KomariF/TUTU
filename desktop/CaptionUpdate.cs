using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// Owned, non-activating title-bar control. Leave Windows in charge of caption
// layout, resizing, snapping, system menus and the minimize/maximize buttons.
sealed partial class Tutu {
    CaptionUpdate caption;
    void InitCaption(){
        if(Opacity==0)return;
        caption=new CaptionUpdate(this);
        caption.Click+=(s,e)=>{
            if(closing||!Enabled||browser.CoreWebView2==null)return;
            Activate();
            if(stage=="download"||stage=="ready"||stage=="available")Notify(stage,reason,true);
            else HandleUpdate("\"check-update\"");
        };
        Move+=(s,e)=>caption.Align();
        Resize+=(s,e)=>caption.Align();
        VisibleChanged+=(s,e)=>caption.Align();
        caption.Align();
    }
    sealed class CaptionUpdate : Form {
        [StructLayout(LayoutKind.Sequential)]
        struct Rect { public int left,top,right,bottom; }
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd,int attr,out Rect rect,int size);
        readonly Tutu host;
        readonly ToolTip hint=new ToolTip{ShowAlways=true,InitialDelay=250,ReshowDelay=100};
        bool hover;
        string state="";
        protected override bool ShowWithoutActivation {get{return true;}}
        protected override CreateParams CreateParams {
            get{var cp=base.CreateParams;cp.ExStyle|=0x08000080;return cp;}
        }
        public CaptionUpdate(Tutu parent){
            host=parent;
            AutoScaleMode=AutoScaleMode.None;
            FormBorderStyle=FormBorderStyle.None;
            ShowInTaskbar=false;StartPosition=FormStartPosition.Manual;
            DoubleBuffered=true;Cursor=Cursors.Hand;AccessibleRole=AccessibleRole.PushButton;
            MouseEnter+=(s,e)=>{hover=true;Invalidate();};
            MouseLeave+=(s,e)=>{hover=false;Invalidate();};
            SetState("quiet");
        }
        public void Align(){
            if(IsDisposed||host.closing||host.IsDisposed||!host.IsHandleCreated)return;
            if(!host.Visible||host.WindowState==FormWindowState.Minimized){Hide();return;}
            var origin=host.PointToScreen(Point.Empty);
            var height=SystemInformation.CaptionHeight;
            int top=origin.Y-height;
            int left=origin.X+host.ClientSize.Width-3*Math.Max(SystemInformation.CaptionButtonSize.Width,height*2);
            Rect buttons;
            if(DwmGetWindowAttribute(host.Handle,5,out buttons,16)==0&&buttons.left>0&&buttons.right>buttons.left&&
                buttons.left<host.Width&&buttons.right<=host.Width+2&&buttons.bottom>buttons.top){
                left=host.Left+buttons.left;
                var y=host.Top+buttons.top;
                if(origin.Y-y>=18&&origin.Y-y<=height+5){top=y;height=origin.Y-y;}
            }
            int size=Math.Max(16,(int)(height*.82));
            var box=new Rectangle(left-size-8,top+(height-size)/2,size,size);
            if(box.Left<origin.X||box.Bottom>origin.Y){Hide();return;}
            if(Size!=box.Size||Region==null){
                Size=box.Size;
                using(var path=new GraphicsPath()){
                    path.AddEllipse(0,0,size,size);
                    Region=new Region(path);
                }
            }
            Location=box.Location;
            if(!Visible)Show(host);
        }
        public void SetState(string next){
            if(IsDisposed)return;
            state=next;
            AccessibleName=next=="available"?"查看新版本与更新说明":next=="ready"?"更新已就绪，查看安装选项":
                next=="download"?"正在下载 "+host.percent+"%":next=="checking"?"正在检查更新":"检查更新";
            hint.SetToolTip(this,AccessibleName);
            Invalidate();
        }
        protected override void OnPaint(PaintEventArgs e){
            var g=e.Graphics;
            g.SmoothingMode=SmoothingMode.AntiAlias;
            bool download=state=="available"||state=="ready"||state=="download";
            g.Clear(hover?Color.FromArgb(201,229,255):download?Color.FromArgb(222,238,255):Color.FromArgb(237,244,251));
            g.ScaleTransform(Width/24f,Height/24f);
            using(var pen=new Pen(Color.FromArgb(25,111,190),1.55f)){
                pen.StartCap=pen.EndCap=LineCap.Round;pen.LineJoin=LineJoin.Round;
                if(download){
                    g.DrawLine(pen,12,5,12,15);
                    g.DrawLines(pen,new[]{new Point(8,11),new Point(12,15),new Point(16,11)});
                    g.DrawLine(pen,7,18,17,18);
                    if(state=="download"&&host.percent>0)g.DrawArc(pen,1,1,22,22,-90,3.6f*host.percent);
                }else{
                    g.DrawArc(pen,6,6,12,12,22,287);
                    g.DrawLines(pen,new[]{new Point(16,5),new Point(16,9),new Point(12,9)});
                }
            }
        }
        protected override void Dispose(bool disposing){if(disposing)hint.Dispose();base.Dispose(disposing);}
    }
}
