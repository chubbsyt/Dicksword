using System;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.IO;
using System.Drawing;
using NAudio.Wave;
using Concentus.Structs;
partial class Desk{
 async void StartBench(){
 Peer a=null,b=null;Encoder enc=null;Decoder dec=null;bool finished=false;
 string file=Path.Combine(Environment.CurrentDirectory,"native-final.txt");
 Action<string> log=s=>File.AppendAllText(file,s+Environment.NewLine);
 try{
 room=new Room{key=Wire.Id(),title="Test room",friend="Beta",name="Alpha"};EnterRoom();timer.Start();
 var sw=Stopwatch.StartNew();
 for(int i=0;i<9;i++){await Task.Delay(1100);log(Perf.Sample().Replace("{","{\"phase\":\"idle\",\"i\":"+i+","));}
 var key=Wire.Id();var check=Wire.Open(key,Wire.Seal(key,new Msg{type="join"}));if(check.type!="join")throw new Exception("Message test");
 a=new Peer(true,null);b=new Peer(true,null);
 var music=OpusDecoder.Create(48000,2);var speaker=OpusDecoder.Create(48000,1);int count=0;
 short[] pcm1=new short[960],pcm2=new short[1920];int audio1=0,audio2=0;
 dec=new Decoder();dec.Frame=img=>{Interlocked.Increment(ref count);var old=video.Exchange(img,false);RefreshView();return old;};dec.Error=log;
 b.Data=(i,d)=>{if(i==3)dec.Push(d);if(i==1)audio1+=speaker.Decode(d,0,d.Length,pcm1,0,960,false);if(i==2)audio2+=music.Decode(d,0,d.Length,pcm2,0,960,false);};
 b.Remote("offer",a.Local("offer"));a.Remote("answer",b.Local("answer"));for(int i=0;i<70&&!a.Ready;i++)await Task.Delay(100);
 if(!a.Ready)throw new Exception("Peer failed");
 peer=a;online=other=voice=true;activeMembers=new Member[]{new Member{p=a,up=true,talking=true,name="Beta"}};UpdateRoom();ShowVoice();
 dec.Start(1920,1080,false);
 var audioStream=new Audio{sending=true,Send=(ch,data,n)=>a.Send(ch,data,n)};
 var line=new Audio.Frames(true,WaveFormat.CreateIeeeFloatWaveFormat(48000,2),audioStream);
 var chatAudio=new Audio.Frames(false,WaveFormat.CreateIeeeFloatWaveFormat(48000,2),audioStream);
 float[] pcm=new float[1920];for(int i=0;i<pcm.Length;i++)pcm[i]=(float)Math.Sin(i*.08)*.5f;
 byte[] buf=new byte[pcm.Length*4];Buffer.BlockCopy(pcm,0,buf,0,buf.Length);
 MediaProcess.Worker(delegate{var tick=Stopwatch.StartNew();long next=0;while(!finished){line.Input(buf,buf.Length);chatAudio.Input(buf,buf.Length);next+=20;Thread.Sleep(Math.Max(1,(int)(next-tick.ElapsedMilliseconds)));}});
 enc=new Encoder(new Source{test=true,bounds=new Rectangle(0,0,1920,1080)},5,0);
 enc.Reset=()=>{};enc.Output=chunk=>a.Send(3,chunk,chunk.Length);enc.Note=log;enc.Pending=()=>a.Pending(3);enc.Start("Auto");
 await Task.Delay(10000);
 for(int i=0;i<9;i++){await Task.Delay(1100);log(Perf.Sample().Replace("{","{\"phase\":\"video\",\"i\":"+i+",\"ms\":"+sw.ElapsedMilliseconds+",\"bytes\":"+enc.total+",\"frames\":"+count+",\"voice\":"+audio1+",\"music\":"+audio2+","));}
 Pop(true);player.Opacity=0;player.Width=765;int x=video.Width;player.Width=1070;log("resize "+x+" to "+video.Width);player.Close();
 log("END");
 }catch(Exception ex){log(ex.ToString());}
 finally{finished=true;if(enc!=null)enc.Dispose();if(dec!=null)dec.Dispose();peer=null;if(a!=null)a.Dispose();if(b!=null)b.Dispose();Close();}
 }
}
