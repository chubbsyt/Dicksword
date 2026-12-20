using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.IO;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

class Source {
 public string title;public Rectangle bounds;public IntPtr window;public bool test;
 public override string ToString(){return title;}
 public string Input(int fps,bool gpu){
 if(test)return "-re -readrate_initial_burst 0 -stream_loop -1 -i clip.y4m";
 if(gpu&&window==IntPtr.Zero&&Screen.AllScreens.Length==1)return "-f lavfi -i ddagrab=framerate="+fps+":output_idx=0";
 string p="-probesize 32 -analyzeduration 1 -f gdigrab -framerate "+fps+" -draw_mouse 1 ";
 if(window!=IntPtr.Zero)return p+"-i hwnd="+window.ToInt64();
 return p+"-offset_x "+bounds.X+" -offset_y "+bounds.Y+" -video_size "+bounds.Width+"x"+bounds.Height+" -i desktop";
 }
}
class MediaProcess:IDisposable{
 public Process proc;public volatile bool stop;public string last="";
 public void Launch(string args){
 var psi=new ProcessStartInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"ffmpeg.exe"),"-nostats -loglevel error -hide_banner "+args);
 psi.CreateNoWindow=true;psi.UseShellExecute=false;psi.RedirectStandardInput=psi.RedirectStandardOutput=psi.RedirectStandardError=true;
 proc=new Process{StartInfo=psi};proc.ErrorDataReceived+=(s,e)=>{if(!String.IsNullOrWhiteSpace(e.Data)&&last.Length<420)last+=e.Data+" ";};
 if(!proc.Start())throw new Exception("Unable to start FFmpeg.");proc.BeginErrorReadLine();
 }
 public virtual void Dispose(){stop=true;try{if(proc!=null&&!proc.HasExited)proc.Kill();}catch{}}
 public static void Worker(Action action){var t=new Thread(delegate(){try{action();}catch(Exception ex){Trace.WriteLine(ex);}});t.IsBackground=true;t.Start();}
}
class Decoder:MediaProcess{
 NamedPipeServerStream pipe;public Func<Bitmap,Bitmap> Frame;public Action<string> Error;
 readonly BlockingCollection<byte[]> q=new BlockingCollection<byte[]>(160);
 public int width,height,frames;
 public void Start(int w,int h,bool preview){
 if(w<2||h<2||w>7680||h>4320||(long)w*h>34000000)throw new Exception("Unsupported frame size");
 double scale=preview?Math.Min(1,800.0/w):1;
 width=(int)(w*scale)&~1;height=Math.Max(2,(int)(h*scale)&~1);
 var sec=new PipeSecurity();sec.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User,PipeAccessRights.FullControl,AccessControlType.Allow));
 string token="dsv-"+Guid.NewGuid().ToString("N");
 pipe=new NamedPipeServerStream(token,PipeDirection.In,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,1048576,0,sec);
 var waiting=pipe.BeginWaitForConnection(null,null);
 Launch("-threads 3 -thread_type slice -flags low_delay -probesize 2048 -analyzeduration 1 -max_pixels 34000000 -f h264 -i pipe:0 -an -filter_threads 2 -vf "+(preview?"fps=15,":"")+"scale="+width+":"+height+":flags=fast_bilinear,format=bgra -threads 1 -fps_mode passthrough -f rawvideo -y " + @"\\.\pipe\"+token);
 Worker(delegate{
 try{var dst=proc.StandardInput.BaseStream;foreach(byte[] buf in q.GetConsumingEnumerable()){if(stop)break;dst.Write(buf,0,buf.Length);}}
 catch{}});
 Worker(delegate{
 try{
 if(!waiting.AsyncWaitHandle.WaitOne(7000))throw new IOException("Video output unavailable");pipe.EndWaitForConnection(waiting);
 var stream=pipe;byte[] pixels=new byte[width*height*4];Bitmap returned=null;
 while(!stop){
 int got=0;while(got<pixels.Length){int n=stream.Read(pixels,got,pixels.Length-got);if(n<=0)throw new EndOfStreamException();got+=n;}
 frames++;if(Frame==null)continue;
 var bmp=returned??new Bitmap(width,height,PixelFormat.Format32bppRgb);
 var img=bmp.LockBits(new Rectangle(0,0,width,height),ImageLockMode.WriteOnly,PixelFormat.Format32bppRgb);
 Marshal.Copy(pixels,0,img.Scan0,pixels.Length);bmp.UnlockBits(img);returned=Frame(bmp);if(returned!=null&&(returned.Width!=width||returned.Height!=height)){returned.Dispose();returned=null;}
 }
 }catch{if(!stop&&Error!=null)Error("Decoder stopped. "+last);}
 });
 }
 public void Push(byte[] buf){if(!stop&&!q.IsAddingCompleted&&!q.TryAdd(buf)){Dispose();if(Error!=null)Error("Video decode queue full. Lower the preset.");}}
 public override void Dispose(){base.Dispose();q.CompleteAdding();if(pipe!=null)pipe.Dispose();}
}
class Encoder:IDisposable{
 public Source src;public int w,h,f,rate;public string codec;public volatile bool stop;
 public Action<string> Note;public Action<byte[]> Output;public Action Reset;public Func<int> Pending;
 public long total;public MediaProcess current;public bool auto;public int maxW,maxH;
 public static readonly string[] Names={"Auto · 1080p60","Source · native 60","Eco · 720p30","Game · 720p60","Movie · 1080p30","Game · 1080p60","High · 1440p60","Detail · 4K30"};
 public static int[] Rates={12,35,3,6,8,16,25,30};
 public Encoder(Source source,int preset,int cap){
 src=source;auto=preset==0;f=(new[]{60,60,30,60,30,60,60,30})[preset];rate=cap==0?Rates[preset]:cap;
 maxH=(new[]{1080,4320,720,720,1080,1080,1440,2160})[preset];maxW=preset==1?7680:maxH*16/9;
 Fit();
 }
 void Fit(){var r=src.bounds;double s=Math.Min(1,Math.Min(maxW/(double)r.Width,maxH/(double)r.Height));w=Math.Max(2,(int)(r.Width*s)&~1);h=Math.Max(2,(int)(r.Height*s)&~1);}
 public string Args(string enc,bool direct){
 string input=src.Input(f,direct);
 string filter=direct?"":" -vf scale="+w+":"+h+":flags=fast_bilinear,format=yuv420p";
 string tuning=enc=="h264_nvenc"?" -preset p3 -tune ull -rc cbr -zerolatency 1 -rc-lookahead 0 -delay 0":enc=="h264_qsv"?" -preset veryfast -async_depth 1 -look_ahead 0":enc=="h264_amf"?" -usage ultralowlatency -quality speed": " -preset ultrafast -tune zerolatency -threads 4 -x264-params repeat-headers=1:scenecut=0";
 return input+" -filter_threads 2"+filter+" -an -c:v "+enc+tuning+" -bf 0 -g "+f+" -b:v "+rate+"M -maxrate "+rate+"M -bufsize "+(rate*200)+"k -fps_mode passthrough -flush_packets 1 -f h264 pipe:1";
 }
 public void Start(string pref){MediaProcess.Worker(delegate{Run(pref);});}
 void Run(string pref){
 string[] choices=pref=="Auto"?new[]{"h264_nvenc","h264_qsv","h264_amf","libx264"}:new[]{pref};
 foreach(string enc in choices){
 if(stop)return;
 bool direct=enc=="h264_nvenc"&&!src.test&&src.window==IntPtr.Zero&&Screen.AllScreens.Length==1&&w==src.bounds.Width&&h==src.bounds.Height;
 for(int retry=0;retry<4&&!stop;retry++){
 bool opened=false;var p=current=new MediaProcess();codec=enc;
 try{
 p.Launch(Args(enc,direct));if(stop)return;
 var input=p.proc.StandardOutput.BaseStream;byte[] b=new byte[16384];long started=0;
 while(!stop){
 int n=input.Read(b,0,b.Length);if(n<=0)break;
 if(!opened){opened=true;Reset();Note(enc+"   "+w+" × "+h+"   "+f+" fps target   "+rate+" Mbps cap");}
 if(Pending!=null&&Pending()>Math.Max(128000,rate*24000)){
 if(started==0)started=Stopwatch.GetTimestamp();
 if(Stopwatch.GetTimestamp()-started>Stopwatch.Frequency/2){
 if(auto&&rate>3){rate=Math.Max(3,rate*2/3);maxH=720;maxW=1280;if(rate<6)f=30;Fit();direct=false;opened=false;Note("Reducing load due to network queue");break;}
 Note("Upload overloaded. Try Auto or a lower bitrate.");return;
 }
 }else started=0;
 byte[] chunk=new byte[n];Buffer.BlockCopy(b,0,chunk,0,n);total+=n;Output(chunk);
 }
 if(opened){if(!stop)Note("Capture ended. "+p.last);return;}
 if(direct){direct=false;continue;}
 if(retry==0&&auto&&enc=="libx264"&&rate>6){rate=6;maxH=720;maxW=1280;Fit();continue;}
 break;
 }catch(Exception e){if(!stop)Note(e.Message);break;}finally{p.Dispose();}
 }
 }
 if(!stop)Note("No working encoder or capture source. "+(current==null?"":current.last));
 }
 public void Dispose(){stop=true;var p=current;if(p!=null)p.Dispose();}
}

