using System;
using System.IO;
using System.Threading;
using System.Runtime.InteropServices;
using NAudio.CoreAudioApi;
using NAudio.Wave;
using Concentus.Structs;
using Concentus.Enums;
using System.Diagnostics;
class Loop:WasapiCapture{
 public Loop(MMDevice dev):base(dev,false,25){}
 protected override AudioClientStreamFlags GetAudioClientStreamFlags(){return base.GetAudioClientStreamFlags()|AudioClientStreamFlags.Loopback;}
}
class Audio:IDisposable{
 [DllImport("user32.dll")]static extern short GetAsyncKeyState(int key);
 public volatile int micGain=100,threshold=-42,hold=250,mode,key=119;
 public volatile bool normalize=true;public volatile bool muted,monitor,deaf,silence,noise=true,echo=true;
 public volatile int voiceLevel,streamLevel,volume=100,sound=100;
 public volatile bool live;public Action<int,byte[],int> Send;
 public Action<string> Error;public int output=-1;
 public volatile bool sending,playing;
 long tail,echoTail; public Audio returnPath;
 WasapiCapture mic,loop;
 public bool Mic{get{return mic!=null;}}public bool Music{get{return loop!=null;}}
 public static MMDevice Device(bool render,string id){
 using(var e=new MMDeviceEnumerator())return String.IsNullOrEmpty(id)?e.GetDefaultAudioEndpoint(render?DataFlow.Render:DataFlow.Capture,Role.Multimedia):e.GetDevice(id);
 }
 public void Start(bool music,string device){
 Stop(music);
 var dev=Device(music,device);
 WasapiCapture cap=music?(WasapiCapture)new Loop(dev):new WasapiCapture(dev,false,25);
 var fmt=cap.WaveFormat;
 if(fmt.BitsPerSample!=32&&fmt.BitsPerSample!=16&&fmt.BitsPerSample!=24){cap.Dispose();throw new Exception("Choose a standard playback format in Windows Sound.");}
 var frames=new Frames(music,fmt,this);
 cap.DataAvailable+=(s,e)=>{try{if(cap==(music?loop:mic))frames.Input(e.Buffer,e.BytesRecorded);}catch(Exception ex){if(Error!=null)Error(ex.Message);}};
 cap.RecordingStopped+=(s,e)=>{if(e.Exception!=null&&Error!=null)Error(e.Exception.Message);};
 if(music)loop=cap;else mic=cap;
 try{cap.StartRecording();}catch{Stop(music);throw;}
 }
 public void Stop(bool music){
 var cap=music?loop:mic;
 if(music){loop=null;streamLevel=0;}else{mic=null;live=false;voiceLevel=0;monitor=false;}
 if(cap!=null){try{cap.StopRecording();cap.Dispose();}catch{}}
 }
 public class Frames{
 readonly int chans,count,srcChannels,rate,step;
 readonly float[] frame;
 readonly byte[] packet=new byte[4000];
 double phase;int at;
 float floor=.003f;
 readonly bool music,floating;
 Audio owner;
 readonly OpusEncoder enc;
 public Frames(bool stereo,WaveFormat fmt,Audio o){
 owner=o;music=stereo;chans=music?2:1;count=chans*960;srcChannels=fmt.Channels;step=fmt.BitsPerSample/8;rate=fmt.SampleRate;
 floating=step==4&&fmt.Encoding!=WaveFormatEncoding.Pcm;
 frame=new float[count];enc=OpusEncoder.Create(48000,chans,music?OpusApplication.OPUS_APPLICATION_AUDIO:OpusApplication.OPUS_APPLICATION_VOIP);enc.Bitrate=music?160000:36000;enc.Complexity=5;
 }
 float Sample(byte[] b,int n){
 if(floating)return BitConverter.ToSingle(b,n);
 if(step==2)return BitConverter.ToInt16(b,n)/32768f;
 if(step==3)return ((b[n]<<8)|(b[n+1]<<16)|(b[n+2]<<24))/2147483648f;
 return BitConverter.ToInt32(b,n)/2147483648f;
 }
 public void Input(byte[] data,int length){
 int stride=step*srcChannels;
 for(int i=0;i+stride<=length;i+=stride){
 phase+=48000;
 while(phase>=rate){
 phase-=rate;
 float l=Sample(data,i),r=srcChannels>1?Sample(data,i+step):l;
 if(music){if(srcChannels>=6){float center=Sample(data,i+step*2)*.707f;l+=center+Sample(data,i+step*4)*.5f;r+=center+Sample(data,i+step*5)*.5f;}frame[at++]=l;frame[at++]=r;}
 else frame[at++]=(l+r)*.005f*owner.micGain;
 if(at==count){at=0;Flush();}
 }
 }
 }
 void Flush(){
 double power=0;for(int i=0;i<count;i++)power+=frame[i]*frame[i];
 float rms=(float)Math.Sqrt(power/count);
 int level=Math.Min(100,(int)(rms*380));
 if(music){owner.streamLevel=level;if(owner.silence||!owner.sending)return;}
 else{
 owner.voiceLevel=level;long now=Stopwatch.GetTimestamp();
 if(rms>Math.Pow(10,owner.threshold/20.0))owner.tail=now+(long)owner.hold*Stopwatch.Frequency/1000;
 bool pressed=owner.mode>=2&&(GetAsyncKeyState(owner.key)&0x8000)!=0;
 owner.live=!owner.muted&&(owner.mode==0||owner.mode==1&&now<owner.tail||owner.mode==2&&pressed||owner.mode==3&&!pressed);
 if(!owner.live||(!owner.monitor&&!owner.sending))return;
 floor=.985f*floor+.015f*Math.Min(.015f,rms);
 float gain=owner.noise&&rms<Math.Min(.002,1.25*floor)?.45f:1f;
 if(owner.echo&&owner.echoTail>now&&rms<.009)gain*=.6f;
 for(int i=0;i<count;i++)frame[i]=Math.Max(-1,Math.Min(1,frame[i]*gain));
 }
 int len=enc.Encode(frame,0,960,packet,0,packet.Length);
 if(!music&&owner.monitor&&!owner.sending)owner.Play(false,packet,len,true);
 if(owner.sending&&owner.Send!=null)owner.Send(music?2:1,packet,len);
 }
 }
 public class Level {
 double boost=1,guard=1;
 public bool Apply(short[] pcm,int count,int percent,bool adjust){
 double sum=0;int peak=0;
 for(int i=0;i<count;i++){int v=pcm[i];sum+=(double)v*v;peak=Math.Max(peak,Math.Abs(v));}
 double rms=Math.Sqrt(sum/Math.Max(1,count));
 if(adjust&&rms>145){
 double target=Math.Min(3,Math.Max(1,2900/rms));
 boost+=(target-boost)*(target>boost?.055:.42);
 }else if(!adjust)boost=1;
 double desired=boost*percent*.01;
 double allowed=peak==0||desired==0?1:Math.Min(1,30950/(peak*desired));
 guard=allowed<guard?allowed:guard+.075*(allowed-guard);
 double level=desired*guard;
 for(int i=0;i<count;i++)pcm[i]=(short)(pcm[i]*level);
 return peak*level>800;
 }
 }
 class Speaker:IDisposable{
 readonly Level level=new Level();
 public OpusDecoder decoder;public BufferedWaveProvider buffer;public WaveOutEvent player;public short[] pcm;byte[] bytes;
 public Speaker(int ch,int output){
 decoder=OpusDecoder.Create(48000,ch);pcm=new short[ch*960];bytes=new byte[pcm.Length*2];
 buffer=new BufferedWaveProvider(new WaveFormat(48000,16,ch)){BufferDuration=TimeSpan.FromMilliseconds(180),DiscardOnBufferOverflow=true};
 player=new WaveOutEvent{DeviceNumber=output,DesiredLatency=55,NumberOfBuffers=3};player.Init(buffer);player.Play();
 }
 public bool Feed(byte[] b,int n,int volume,bool normalize){
 int frames=decoder.Decode(b,0,n,pcm,0,960,false);
 int samples=frames*buffer.WaveFormat.Channels;bool loud=level.Apply(pcm,samples,volume,normalize);
 Buffer.BlockCopy(pcm,0,bytes,0,samples*2);
 if(buffer.BufferedDuration.TotalMilliseconds>90)buffer.ClearBuffer();
 buffer.AddSamples(bytes,0,samples*2);return loud;
 }
 public void Dispose(){player.Dispose();}
 }
 Speaker[] speakers=new Speaker[2];
 public void Play(bool music,byte[] b,int len,bool test){
 if((!playing&&!test)||deaf||len>4000)return;
 lock(speakers){int i=music?1:0;if(speakers[i]==null)speakers[i]=new Speaker(music?2:1,output);
 if(speakers[i].Feed(b,len,music?sound:volume,normalize&&!music)&&!test)(returnPath??this).echoTail=Stopwatch.GetTimestamp()+Stopwatch.Frequency/6;}
 }
 public void Reset(){lock(speakers)for(int i=0;i<2;i++){if(speakers[i]!=null)speakers[i].Dispose();speakers[i]=null;}}
 public void Dispose(){sending=playing=false;Stop(true);Stop(false);Reset();}
}
