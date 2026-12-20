using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Diagnostics;
using System.Collections.Generic;
using System.Net;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using Org.BouncyCastle.Crypto.Modes;
using Org.BouncyCastle.Crypto.Engines;
using Org.BouncyCastle.Crypto.Parameters;

class Msg {
 public string type,id,text,name,token,info,gif;
 public long size,at;

 public bool flag,mine,pending,owner;public List<string> targets;
}
class Room {
 public string name="Player",friend="Friend",title="Our room",key;
 public bool owner,paired;public string device=Wire.Id();public Dictionary<string,string> known=new Dictionary<string,string>();
 public List<Msg> log=new List<Msg>();
 public static string Dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Sideby");
 static string FileName=Path.Combine(Dir,"room-native.dat");
 public static Room Load(){
 string file=File.Exists(FileName)?FileName:Path.Combine(Dir,"room-v3.dat");
 if(!File.Exists(file))return null;
 Room room=Wire.Read<Room>(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(file),null,DataProtectionScope.CurrentUser)));
 if(room!=null&&file!=FileName){room.paired=!String.IsNullOrEmpty(room.key);foreach(var m in room.log){if(m.type==null)m.type="chat";}}
 return room;
 }
 public void Save(){Store(Wire.Json(this));}
 public static void Store(string json){
 Directory.CreateDirectory(Dir);string f=FileName+".new";
 File.WriteAllBytes(f,ProtectedData.Protect(Encoding.UTF8.GetBytes(json),null,DataProtectionScope.CurrentUser));
 if(File.Exists(FileName))File.Replace(f,FileName,null);else File.Move(f,FileName);
 }
}
static class Wire {
 public static string Json(object o){return new JavaScriptSerializer().Serialize(o);}
 public static T Read<T>(string s){return new JavaScriptSerializer().Deserialize<T>(s);}
 public static byte[] Random(int n){var b=new byte[n];using(var r=RandomNumberGenerator.Create())r.GetBytes(b);return b;}
 public static string B64(byte[] b){return Convert.ToBase64String(b).Replace('+','-').Replace('/','_').TrimEnd('=');}
 public static byte[] Raw(string s){return Convert.FromBase64String(s.Replace('-','+').Replace('_','/').PadRight((s.Length+3)/4*4,'='));}
 public static string Id(){return B64(Random(16));}
 public static string Topic(string k){using(var hash=SHA256.Create())return "dsnative_"+B64(hash.ComputeHash(Raw(k)));}
 static byte[] Box(bool writing,byte[] key,byte[] iv,byte[] input){
 var cipher=new GcmBlockCipher(new AesEngine());cipher.Init(writing,new AeadParameters(new KeyParameter(key),128,iv));
 var output=new byte[cipher.GetOutputSize(input.Length)];int n=cipher.ProcessBytes(input,0,input.Length,output,0);cipher.DoFinal(output,n);return output;
 }
 public static string Seal(string key,Msg m){byte[] iv=Random(12);return B64(iv)+"."+B64(Box(true,Raw(key),iv,Encoding.UTF8.GetBytes(Json(m))));}
 public static Msg Open(string key,string s){var v=s.Split('.');if(v.Length!=2||v[0].Length!=16||s.Length>30000)throw new Exception("Invalid message");return Read<Msg>(Encoding.UTF8.GetString(Box(false,Raw(key),Raw(v[0]),Raw(v[1]))));}
}
class Signal:IDisposable {
 public class Packet{public string message{get;set;} public string @event{get;set;}}
 CancellationTokenSource cancel=new CancellationTokenSource(); ClientWebSocket socket=new ClientWebSocket();
 readonly string key,topic; public Action<Msg> Receive;public Action<string> Error;
 public Signal(string k){key=k;topic=Wire.Topic(k);}
 public async Task Run(){
 try{
 var ct=cancel.Token;await socket.ConnectAsync(new Uri("wss://ntfy.sh/"+topic+"/ws"),ct);
 byte[] b=new byte[16384];
 while(!ct.IsCancellationRequested){
 int n=0;WebSocketReceiveResult r;
 do{r=await socket.ReceiveAsync(new ArraySegment<byte>(b,n,b.Length-n),ct);if(r.MessageType==WebSocketMessageType.Close||n+r.Count>=b.Length)throw new IOException();n+=r.Count;}while(!r.EndOfMessage);
 var p=Wire.Read<Packet>(Encoding.UTF8.GetString(b,0,n));
 if(p.@event=="open")Receive(new Msg{type="ready"});
 if(p.@event=="message"&&p.message!=null){Msg m;try{m=Wire.Open(key,p.message);}catch{continue;}if(m!=null&&m.type!="ready")Receive(m);}
 }
 }catch(Exception e){if(!cancel.IsCancellationRequested)Error("Room service unavailable. "+e.Message);}
 }
 public void Post(Msg m){Task.Run(delegate{
 try{
 byte[] body=Encoding.ASCII.GetBytes(Wire.Seal(key,m));if(body.Length>4090)throw new IOException("Use Manual connection for a large offer.");
 var req=(HttpWebRequest)WebRequest.Create("https://ntfy.sh/"+topic);req.Method="POST";req.AllowAutoRedirect=false;req.Timeout=10000;req.ReadWriteTimeout=10000;
 req.Headers["Cache"]="no";req.Headers["Firebase"]="no";req.ContentType="text/plain";req.ContentLength=body.Length;req.UserAgent="Dicksword-Native/5.0";
 if(cancel.IsCancellationRequested)return;
 using(var s=req.GetRequestStream())s.Write(body,0,body.Length);using(req.GetResponse()){}
 }catch(Exception e){if(!cancel.IsCancellationRequested)Error("Setup failed. "+e.Message);}
 });}
 public void Dispose(){cancel.Cancel();socket.Dispose();}
}
class Peer:IDisposable {
 const string lib="datachannel.dll";
 [StructLayout(LayoutKind.Sequential)]struct Config{
 public IntPtr servers;public int count;public IntPtr proxy,bind;public int certificate;public IntPtr pem,key,pwd;public int policy;public byte tcp,mux,manual,media;public ushort low,high;public int mtu,max;public byte insecure;}
 [StructLayout(LayoutKind.Sequential)]struct Channel{public byte unordered,unreliable;public uint lifetime,retries;public IntPtr proto;public byte negotiated,manual;public ushort stream;}
 delegate void Pair(int id,int state,IntPtr p);
 delegate void Callback(int id,IntPtr p);
 delegate void Message(int id,IntPtr data,int len,IntPtr p);
 [DllImport(lib)]static extern int rtcCreatePeerConnection(ref Config c);
 [DllImport(lib)]static extern int rtcDeletePeerConnection(int p);
 [DllImport(lib)]static extern int rtcDeleteDataChannel(int id);
 [DllImport(lib)]static extern int rtcSetLocalDescription(int p,string t);
 [DllImport(lib)]static extern int rtcSetRemoteDescription(int p,string s,string t);
 [DllImport(lib)]static extern int rtcGetLocalDescription(int p,StringBuilder b,int len);
 [DllImport(lib)]static extern int rtcSetGatheringStateChangeCallback(int p,Pair c);
 [DllImport(lib)]static extern int rtcSetStateChangeCallback(int p,Pair c);
 [DllImport(lib)]static extern int rtcCreateDataChannelEx(int p,string name,ref Channel c);
 [DllImport(lib)]static extern int rtcSetOpenCallback(int id,Callback c);
 [DllImport(lib)]static extern int rtcSetClosedCallback(int id,Callback c);
 [DllImport(lib)]static extern int rtcSetMessageCallback(int id,Message c);
 [DllImport(lib)]static extern int rtcGetBufferedAmount(int id);
 [DllImport(lib)]static extern int rtcSendMessage(int id,byte[] b,int n);
 public Action Opened,Lost;public Action<int,byte[]> Data;
 readonly int[] ids=new int[5];int pc;volatile bool disposed;public volatile bool Ready;ManualResetEventSlim gathered=new ManualResetEventSlim();
 public long up,down;
 Pair gather,state;Callback opened,closed;Message message;
 public Peer(bool local,string relay){
 var servers=new List<IntPtr>();if(!local)servers.Add(Marshal.StringToHGlobalAnsi("stun:stun.l.google.com:19302"));
 if(!String.IsNullOrWhiteSpace(relay))servers.Add(Marshal.StringToHGlobalAnsi(relay));
 var arr=Marshal.AllocHGlobal(Math.Max(1,servers.Count)*8);for(int i=0;i<servers.Count;i++)Marshal.WriteIntPtr(arr,8*i,servers[i]);
 var cfg=new Config{servers=arr,count=servers.Count,manual=1,max=262144};
 try{pc=rtcCreatePeerConnection(ref cfg);}finally{foreach(var ptr in servers)Marshal.FreeHGlobal(ptr);Marshal.FreeHGlobal(arr);}
 Check(pc);
 gather=delegate(int id,int s,IntPtr p){if(s==2)gathered.Set();};
 state=delegate(int id,int s,IntPtr p){if(!disposed&&s>=4&&Lost!=null)Lost();};
 opened=delegate(int id,IntPtr ptr){if(!disposed&&id==ids[0]){Ready=true;if(Opened!=null)Opened();}};
 closed=delegate(int id,IntPtr ptr){if(!disposed&&id==ids[0]){Ready=false;if(Lost!=null)Lost();}};
 message=delegate(int id,IntPtr ptr,int n,IntPtr u){
 if(disposed||n<1||n>262144)return;try{var data=new byte[n];Marshal.Copy(ptr,data,0,n);Interlocked.Add(ref down,n);if(Data!=null)Data(Array.IndexOf(ids,id),data);}catch{}};
 rtcSetGatheringStateChangeCallback(pc,gather);rtcSetStateChangeCallback(pc,state);
 for(int i=0;i<ids.Length;i++){
 Channel ch=new Channel{negotiated=1,manual=1,stream=(ushort)i};
 if(i==1||i==2){ch.unreliable=1;ch.retries=0;}
 ids[i]=rtcCreateDataChannelEx(pc,"d"+i,ref ch);Check(ids[i]);
 rtcSetMessageCallback(ids[i],message);rtcSetOpenCallback(ids[i],opened);rtcSetClosedCallback(ids[i],closed);
 }
 }
 static void Check(int x){if(x<0)throw new Exception("WebRTC error "+x);}
 public string Local(string kind){
 Check(rtcSetLocalDescription(pc,kind));gathered.Wait(5500);if(disposed)throw new OperationCanceledException();
 var s=new StringBuilder(24000);Check(rtcGetLocalDescription(pc,s,s.Capacity));return s.ToString();
 }
 public void Remote(string type,string s){Check(rtcSetRemoteDescription(pc,s,type));}
 public int Pending(int ch){return disposed?0:rtcGetBufferedAmount(ids[ch]);}
 public bool Send(int ch,byte[] buf,int n){
 if(disposed||!Ready)return false;int result=rtcSendMessage(ids[ch],buf,n);if(result<0)return false;
 Interlocked.Add(ref up,n);return true;}
 public void Send(Msg m){var b=Encoding.UTF8.GetBytes(Wire.Json(m));Send(0,b,b.Length);}
 public void Dispose(){if(disposed)return;disposed=true;Ready=false;gathered.Set();foreach(int id in ids)rtcDeleteDataChannel(id);rtcDeletePeerConnection(pc);GC.KeepAlive(this);}
}
