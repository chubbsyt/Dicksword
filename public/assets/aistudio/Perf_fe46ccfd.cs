using System;using System.Diagnostics;using System.Collections.Generic;using System.Runtime.InteropServices;
static class Perf {
 public static Process runtime=Process.GetCurrentProcess();

 static readonly object performanceLock=new object();
 static Dictionary<long,long> previous=new Dictionary<long,long>();
 static long lastCheck;
 [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags,uint id);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snapshot,ref Entry entry);
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool Process32NextW(IntPtr snapshot,ref Entry entry);
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]
 struct Entry{
 public uint size,usage,pid;public IntPtr heap;public uint mod,threads,parent;public int priority;public uint flags;
 [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string name;
 }
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
 [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access,bool inherit,uint pid);
 [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h,out long created,out long exit,out long kernel,out long user);
 [DllImport("psapi.dll")] static extern bool GetProcessMemoryInfo(IntPtr h,[In,Out] byte[] data,int size);
 [DllImport("pdh.dll")] static extern uint PdhOpenQueryW(IntPtr file,IntPtr tag,out IntPtr query);
 [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhAddEnglishCounterW(IntPtr query,string path,IntPtr tag,out IntPtr counter);
 [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr query);
 [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr query);
 [DllImport("pdh.dll")] static extern uint PdhGetFormattedCounterArrayW(IntPtr counter,uint format,ref uint size,out uint count,IntPtr data);
 [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhAddCounterW(IntPtr query,string path,IntPtr tag,out IntPtr counter);
 static IntPtr gpuQuery,gpuCounter;
 static string Number(double n){return n.ToString("0.0",System.Globalization.CultureInfo.InvariantCulture);}
 static string Gpu(HashSet<uint> ids,bool reset){
 try{
 if(reset&&gpuQuery!=IntPtr.Zero){PdhCloseQuery(gpuQuery);gpuQuery=IntPtr.Zero;}
 if(gpuQuery==IntPtr.Zero){
 if(PdhOpenQueryW(IntPtr.Zero,IntPtr.Zero,out gpuQuery)!=0)return "null";
 if(PdhAddEnglishCounterW(gpuQuery,@"\GPU Engine(*)\Utilization Percentage",IntPtr.Zero,out gpuCounter)!=0&&PdhAddCounterW(gpuQuery,@"\GPU Engine(*)\Utilization Percentage",IntPtr.Zero,out gpuCounter)!=0){PdhCloseQuery(gpuQuery);gpuQuery=IntPtr.Zero;return "null";}
 PdhCollectQueryData(gpuQuery);return "null";
 }
 if(PdhCollectQueryData(gpuQuery)!=0)return "null";
 uint n=0,count;
 PdhGetFormattedCounterArrayW(gpuCounter,0x200,ref n,out count,IntPtr.Zero);
 if(n<24||n>16777216)return "null";
 IntPtr block=Marshal.AllocHGlobal((int)n);
 try{
 if(PdhGetFormattedCounterArrayW(gpuCounter,0x200,ref n,out count,block)!=0)return "null";
 var engines=new Dictionary<string,double>();double peak=-1;
 for(int i=0;i<count;i++){
 IntPtr item=IntPtr.Add(block,i*24);
 if(Marshal.ReadInt32(item,8)>1)continue;
 string key=Marshal.PtrToStringUni(Marshal.ReadIntPtr(item));if(key==null||!key.StartsWith("pid_"))continue;
 int end=key.IndexOf('_',4);uint id;
 if(end<5||!UInt32.TryParse(key.Substring(4,end-4),out id)||!ids.Contains(id))continue;
 string engine=key.Substring(end);
 double v=BitConverter.Int64BitsToDouble(Marshal.ReadInt64(item,16));if(Double.IsNaN(v)||v<0)continue;
 double sum;engines.TryGetValue(engine,out sum);engines[engine]=sum+v;peak=Math.Max(peak,sum+v);
 }
 return peak<0?"null":Number(Math.Min(100,peak));
 }finally{Marshal.FreeHGlobal(block);}
 }catch(Exception){return "null";}
 }
 public static string Sample(){
 lock(performanceLock){
 if(runtime==null||runtime.HasExited)return "{}";
 uint app=(uint)Process.GetCurrentProcess().Id,root=(uint)runtime.Id;
 var ids=new HashSet<uint>{root};var parents=new Dictionary<uint,uint>();
 var snap=CreateToolhelp32Snapshot(2,0);if(snap==new IntPtr(-1))return "{}";
 try{
 var ent=new Entry();ent.size=(uint)Marshal.SizeOf(ent);
 if(Process32FirstW(snap,ref ent))do{
 if(String.Equals(ent.name,"msedge.exe",StringComparison.OrdinalIgnoreCase)||String.Equals(ent.name,"ffmpeg.exe",StringComparison.OrdinalIgnoreCase))parents[ent.pid]=ent.parent;
 }while(Process32NextW(snap,ref ent));
 }finally{CloseHandle(snap);}
 bool changed;
 do{changed=false;foreach(var kv in parents)if(ids.Contains(kv.Value)&&ids.Add(kv.Key))changed=true;}while(changed);
 ids.Add(app);
 long now=Stopwatch.GetTimestamp(),delta=0,ram=0;
 double seconds=(now-lastCheck)/(double)Stopwatch.Frequency;
 bool cold=lastCheck==0||seconds>10;
 var fresh=new Dictionary<long,long>();
 int valid=0;bool memoryOk=true;
 foreach(uint id in ids){
 IntPtr proc=OpenProcess(0x1000,false,id);
 if(proc==IntPtr.Zero)continue;
 try{
 long started,exit,k,u;if(!GetProcessTimes(proc,out started,out exit,out k,out u)||exit!=0)continue;
 long key=started^id,old;fresh[key]=k+u;
 if(previous.TryGetValue(key,out old))delta+=Math.Max(0,k+u-old);
 int size=16+10*IntPtr.Size;
 var data=new byte[size];data[0]=(byte)size;
 bool ok=GetProcessMemoryInfo(proc,data,size);
 long bytes=ok?(IntPtr.Size==8?BitConverter.ToInt64(data,80):BitConverter.ToUInt32(data,44)):0;
 if(bytes<=0)memoryOk=false;else ram+=bytes;
 valid++;
 }finally{CloseHandle(proc);}
 }
 lastCheck=now;previous=fresh;
 if(valid<1||runtime.HasExited)return "{}";
 string cpu=cold||seconds<=0?"null":Number(Math.Min(100,delta/(100000.0*seconds*Environment.ProcessorCount)));
 string gpu=Gpu(ids,cold);
 return String.Format(System.Globalization.CultureInfo.InvariantCulture,"{{\"ram\":{0},\"cpu\":{1},\"gpu\":{2},\"processes\":{3}}}",memoryOk?(ram/1048576).ToString():"null",cpu,gpu,valid);
 }
 }
}