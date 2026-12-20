using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.Threading;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
partial class Desk {
 Encoder encoder;Decoder receiver,preview; bool transmitted;
 [DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr hwnd,out Rect r);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")]static extern bool EnumWindows(WinEnum fn,IntPtr l);
 [DllImport("user32.dll")]static extern IntPtr GetDC(IntPtr h);
 [DllImport("user32.dll")]static extern int ReleaseDC(IntPtr h,IntPtr dc);
 [DllImport("gdi32.dll")]static extern bool StretchBlt(IntPtr dst,int x,int y,int w,int h,IntPtr src,int x1,int y1,int w1,int h1,int flags);
 [DllImport("user32.dll")]static extern bool GetClientRect(IntPtr hwnd,out Rect r);
 delegate bool WinEnum(IntPtr h,IntPtr l);
 struct Rect{public int left,top,right,bottom;public Rectangle Area{get{return Rectangle.FromLTRB(left,top,right,bottom);}}}
 void Sources(){
 if(encoder!=null)return;
 source.Items.Clear();int n=0;
 foreach(var screen in Screen.AllScreens)source.Items.Add(new Source{title="Display "+(++n)+" · "+screen.Bounds.Width+" × "+screen.Bounds.Height,bounds=screen.Bounds});
 EnumWindows(delegate(IntPtr h,IntPtr x){
 if(h==Handle||!IsWindowVisible(h))return true;
 var name=new StringBuilder(256);Rect r;
 if(GetWindowText(h,name,256)>0&&GetClientRect(h,out r)&&r.Area.Width>80&&r.Area.Height>60)source.Items.Add(new Source{title=name.ToString(),window=h,bounds=r.Area});
 return true;},IntPtr.Zero);
 if(source.Items.Count>0)source.SelectedIndex=0;
 }
 void Pop(bool pip){
 if(player!=null){if(full)Full();if(player.TopMost==pip){player.Close();return;}player.TopMost=pip;player.Size=pip?new Size(490,295):new Size(1000,605);player.BringToFront();return;}
 if(cinema)Theatre();
 player=new Form{Icon=Icon,Text="Dicksword  •  "+(pip?"Picture in picture":"Stream"),MinimumSize=new Size(245,160),Size=pip?new Size(490,295):new Size(1000,605),TopMost=pip,BackColor=dark,KeyPreview=true,StartPosition=FormStartPosition.CenterScreen};
 player.Controls.Add(video);player.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape){if(full)Full();else player.Close();}if(e.KeyCode==Keys.F11)Full();};
 player.FormClosed+=(s,e)=>{player=null;full=false;if(!closing){lounge.Controls.Add(video);video.BringToFront();}};
 Dark(player);player.Show();
 }
 void Full(){
 if(player==null)Pop(false);
 if(!full){saved=player.Bounds;oldState=player.WindowState;player.WindowState=FormWindowState.Normal;var monitorBounds=Screen.FromControl(player).Bounds;player.FormBorderStyle=FormBorderStyle.None;player.Bounds=monitorBounds;full=true;}
 else{player.FormBorderStyle=FormBorderStyle.Sizable;player.Bounds=saved;player.WindowState=oldState;full=false;}
 }
 void Theatre(){
 if(player!=null)player.Close();cinema=!cinema;horizontal.Visible=nav.Visible=!cinema;inputs.Visible=split.Visible=info.Visible=meter.Visible=!cinema;tools.Parent.Height=cinema?67:301;
 }
 void RefreshView(){if(Interlocked.Exchange(ref paintPending,1)==0)UI(()=>{Interlocked.Exchange(ref paintPending,0);video.Invalidate();});}
 int paintPending;
 void Preview(Encoder owner){
 var src=owner.src;
 MediaProcess.Worker(delegate{
 while(encoder==owner&&!closing){
 try{
 var r=src.bounds;
 if(src.window!=IntPtr.Zero){Rect b;if(!GetClientRect(src.window,out b))return;r=b.Area;}
 if(r.Width<=0||r.Height<=0)return;
 int w=Math.Min(800,r.Width),h=Math.Min(900,Math.Max(1,r.Height*w/r.Width));var frame=new Bitmap(w,h);
 using(var g=Graphics.FromImage(frame)){
 var dst=g.GetHdc();var screen=GetDC(src.window);
 if(screen!=IntPtr.Zero){StretchBlt(dst,0,0,w,h,screen,r.X,r.Y,r.Width,r.Height,0x00CC0020);ReleaseDC(src.window,screen);}
 g.ReleaseHdc(dst);
 }
 if(encoder!=owner){frame.Dispose();return;}
 video.Video(frame,true);RefreshView();
 }catch{return;}
 Thread.Sleep(95);
 }
 });
 }
 void ToggleShare(){
 if(encoder!=null){StopShare();return;}
 if(!voice)return;
 var src=source.SelectedItem as Source;if(src==null)return;
 if(src.window!=IntPtr.Zero){Rect r;if(!GetClientRect(src.window,out r)||r.Area.Width<4){Note("Select a visible window and refresh devices.");return;}src.bounds=r.Area;}
 if(sound.Checked&&Active&&MessageBox.Show("Share all sound playing on the selected device with everyone in Lounge? This can include notifications and other participants. Choose a separate call output to avoid echo.","Share playback audio",MessageBoxButtons.OKCancel)!=DialogResult.OK)return;
 if(src.window==IntPtr.Zero&&MessageBox.Show("Share everything on "+src.title+"? Other windows and notifications will be visible.","Confirm display",MessageBoxButtons.OKCancel)!=DialogResult.OK)return;
 var sender=encoder=new Encoder(src,quality.SelectedIndex,cap.SelectedIndex==0?0:Int32.Parse(cap.Text));
 transmitted=Active;bool send=transmitted;
 info.Text="Starting capture…";share.Text="Stop sharing";EnablePickers(false);
 sender.Pending=()=>send?VideoPending():0;
 sender.Reset=()=>{
 if(encoder!=sender)return;
 if(send){
 var header=new byte[9];header[0]=1;Buffer.BlockCopy(BitConverter.GetBytes(sender.w),0,header,1,4);Buffer.BlockCopy(BitConverter.GetBytes(sender.h),0,header,5,4);SendVideo(header,9);
 }else{
 if(preview!=null)preview.Dispose();preview=new Decoder();preview.Error=Note;preview.Frame=img=>{if(encoder!=sender){return img;}var old=video.Exchange(img,true);RefreshView();return old;};preview.Start(sender.w,sender.h,true);
 }
 };
 sender.Output=buf=>{if(encoder!=sender)return;if(send){var chunk=new byte[buf.Length+1];Buffer.BlockCopy(buf,0,chunk,1,buf.Length);SendVideo(chunk,chunk.Length);}else if(preview!=null)preview.Push(buf);};
 sender.Note=s=>UI(()=>{if(encoder!=sender)return;if(s.StartsWith("No working")||s.StartsWith("Upload overloaded")||s.StartsWith("Capture ended")){StopShare();Note(s);}else info.Text=s;});
 if(sound.Checked){try{audio.Start(true,outputs[loopDev.SelectedIndex]);Note("Playback capture on. Check the playback meter while sound is playing.");}catch(Exception e){Note("No stream audio. "+e.Message);}}
 if(send)Preview(sender);sender.Start(codec.Text);
 }
 void EnablePickers(bool on){source.Enabled=quality.Enabled=cap.Enabled=codec.Enabled=sound.Enabled=loopDev.Enabled=on;}
 void StopShare(){
 var old=encoder;encoder=null;if(old!=null)old.Dispose();audio.Stop(true);
 var prev=preview;preview=null;if(prev!=null)prev.Dispose();
 if(transmitted)SendVideo(new byte[]{2},1);
 transmitted=false;video.Video(null,true);RefreshView();EnablePickers(true);
 share.Text=Active?"Share screen":"Preview screen";info.Text="Pop out for free resizing. Double-click the video for fullscreen.";
 }
 void StopIncoming(){var d=receiver;receiver=null;if(d!=null)d.Dispose();video.Video(null,false);RefreshView();}
 void StopVideo(){StopShare();StopIncoming();if(player!=null)player.Close();}
 void IncomingVideo(byte[] b){
 if(!micTalk||b.Length<1)return;
 if(b[0]==2){StopIncoming();return;}
 if(b[0]==1&&b.Length==9){
 StopIncoming();var d=receiver=new Decoder();
 d.Frame=img=>{if(receiver!=d||!micTalk){return img;}var old=video.Exchange(img,false);RefreshView();return old;};
 d.Error=Note;d.Start(BitConverter.ToInt32(b,1),BitConverter.ToInt32(b,5),false);
 }else if(b[0]==0&&receiver!=null){byte[] body=new byte[b.Length-1];Buffer.BlockCopy(b,1,body,0,body.Length);receiver.Push(body);}
 }
}
