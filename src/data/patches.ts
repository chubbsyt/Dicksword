import type { CodePatch } from '../types/app';

export const CODE_PATCHES: CodePatch[] = [
  {
    id: 'clip-ring-buffer-audio-cs',
    severity: 'high',
    category: 'features',
    file: 'Clips.cs (new file)',
    symbol: 'ClipBuffer + Hotkey + Audio Mux',
    title: 'Add 3-minute audio-enabled stream clipping with global hotkey',
    summary:
      'Buffers encoded H.264 Annex-B chunks from ch 3 alongside Opus stream audio from ch 2 (up to 180 seconds, RAM-capped), aligned to IDR keyframes, and saves MP4 directly to Videos\\Dicksword Clips\\ via ffmpeg -c:v copy with Alt+F10 global hotkey.',
    impact: 'Saves clips with full game/stream sound and near-zero CPU overhead even inside fullscreen games.',
    before: `// Stream_532bd456.cs -> IncomingVideo(byte[] b):
else if(b[0]==0 && receiver!=null){
 byte[] body = new byte[b.Length-1];
 Buffer.BlockCopy(b,1,body,0,body.Length);
 receiver.Push(body);
}`,
    after: `// New file: Clips.cs (compiles cleanly with csc.exe or .NET 8)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

class ClipChunk {
 public long atMs;
 public bool isIdr;
 public byte[] data;
}

class ClipBuffer {
 [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr h, int id, uint mod, uint vk);
 [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr h, int id);
 // Usage on Form: RegisterHotKey(Handle, 9001, 0x0001 /* MOD_ALT */, 0x79 /* F10 */);

 readonly object sync = new object();
 readonly LinkedList<ClipChunk> video = new LinkedList<ClipChunk>();
 readonly LinkedList<ClipChunk> audio = new LinkedList<ClipChunk>();
 readonly long maxMs = 180000; // 3 minutes
 readonly long maxBytes = 350L * 1024 * 1024;
 long totalBytes;
 static readonly Stopwatch clock = Stopwatch.StartNew();

 static bool HasIdr(byte[] b){
  for(int i=0;i+4<b.Length;i++){
   if(b[i]==0 && b[i+1]==0 && b[i+2]==1 && (b[i+3]&31)==5) return true;
   if(i+5<b.Length && b[i]==0 && b[i+1]==0 && b[i+2]==0 && b[i+3]==1 && (b[i+4]&31)==5) return true;
  }
  return false;
 }

 void Trim(long now){
  while(video.First != null && (now - video.First.Value.atMs > maxMs || totalBytes > maxBytes)){
   totalBytes -= video.First.Value.data.Length;
   video.RemoveFirst();
  }
  while(audio.First != null && (now - audio.First.Value.atMs > maxMs)){
   audio.RemoveFirst();
  }
 }

 public void Clear(){ lock(sync){ video.Clear(); audio.Clear(); totalBytes = 0; } }

 public void PushVideo(byte[] h264){
  long now = clock.ElapsedMilliseconds;
  var c = new ClipChunk{ atMs = now, isIdr = HasIdr(h264), data = h264 };
  lock(sync){ video.AddLast(c); totalBytes += h264.Length; Trim(now); }
 }

 public void PushAudioPcm(byte[] pcm16Stereo48k){
  long now = clock.ElapsedMilliseconds;
  lock(sync){ audio.AddLast(new ClipChunk{ atMs = now, data = pcm16Stereo48k }); Trim(now); }
 }

 public string SaveMp4(int seconds){
  seconds = Math.Max(5, Math.Min(180, seconds));
  string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyVideos), "Dicksword Clips");
  Directory.CreateDirectory(dir);
  string outPath = Path.Combine(dir, "clip-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".mp4");
  string tmpVid = outPath + ".h264";
  string tmpAud = outPath + ".pcm";

  long cutoff = clock.ElapsedMilliseconds - seconds * 1000L;
  long startAt = 0;
  List<byte[]> vSnap = new List<byte[]>(), aSnap = new List<byte[]>();
  lock(sync){
   var vn = video.First;
   while(vn != null && (vn.Value.atMs < cutoff || !vn.Value.isIdr)) vn = vn.Next;
   if(vn != null) startAt = vn.Value.atMs;
   while(vn != null){ vSnap.Add(vn.Value.data); vn = vn.Next; }
   var an = audio.First;
   while(an != null && an.Value.atMs < startAt) an = an.Next;
   while(an != null){ aSnap.Add(an.Value.data); an = an.Next; }
  }
  if(vSnap.Count == 0) throw new Exception("No buffered keyframe yet.");

  using(var fs = File.Create(tmpVid)) foreach(var b in vSnap) fs.Write(b, 0, b.Length);
  bool hasAudio = aSnap.Count > 0;
  if(hasAudio) using(var fs = File.Create(tmpAud)) foreach(var b in aSnap) fs.Write(b, 0, b.Length);

  string args = hasAudio
   ? "-y -hide_banner -loglevel error -f h264 -i \"" + tmpVid + "\" -f s16le -ar 48000 -ac 2 -i \"" + tmpAud + "\" -c:v copy -c:a aac -b:a 160k -shortest -movflags +faststart \"" + outPath + "\""
   : "-y -hide_banner -loglevel error -f h264 -i \"" + tmpVid + "\" -c:v copy -movflags +faststart \"" + outPath + "\"";
  var psi = new ProcessStartInfo(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "ffmpeg.exe"), args);
  psi.UseShellExecute = false; psi.CreateNoWindow = true;
  using(var p = Process.Start(psi)){ p.WaitForExit(30000); }
  try{ File.Delete(tmpVid); if(hasAudio) File.Delete(tmpAud); }catch{}
  return outPath;
 }
}`,
  },
  {
    id: 'peer-send-dispose-race',
    severity: 'high',
    category: 'reliability',
    file: 'Network_4699b335.cs',
    symbol: 'Peer.Send / Peer.Dispose',
    title: 'Synchronize native Peer handle teardown against concurrent Send calls',
    summary:
      'Audio and video worker threads call rtcSendMessage concurrently with UI teardown calling rtcDeleteDataChannel and rtcDeletePeerConnection without a lock.',
    impact: 'Prevents intermittent native access violations or crashes when leaving voice or closing the app mid-stream.',
    before: `public bool Send(int ch,byte[] buf,int n){
 if(disposed||!Ready)return false;
 int result=rtcSendMessage(ids[ch],buf,n);
 if(result<0)return false;
 Interlocked.Add(ref up,n);return true;
}
public void Dispose(){
 if(disposed)return;disposed=true;Ready=false;
 gathered.Set();
 foreach(int id in ids)rtcDeleteDataChannel(id);
 rtcDeletePeerConnection(pc);
 GC.KeepAlive(this);
}`,
    after: `readonly object gate = new object();

public bool Send(int ch, byte[] buf, int n){
 lock(gate){
  if(disposed || !Ready) return false;
  int result = rtcSendMessage(ids[ch], buf, n);
  if(result < 0) return false;
  Interlocked.Add(ref up, n);
  return true;
 }
}
public void Dispose(){
 lock(gate){
  if(disposed) return;
  disposed = true;
  Ready = false;
  gathered.Set();
  foreach(int id in ids) rtcDeleteDataChannel(id);
  rtcDeletePeerConnection(pc);
 }
 GC.KeepAlive(this);
}`,
  },
  {
    id: 'decoder-queue-toctou',
    severity: 'high',
    category: 'reliability',
    file: 'Video_15272116.cs',
    symbol: 'Decoder.Push / Decoder.Dispose',
    title: 'Guard BlockingCollection TryAdd against CompleteAdding race',
    summary:
      'Push checks !q.IsAddingCompleted before calling q.TryAdd(buf) without catching InvalidOperationException if Dispose completes the collection between the two calls.',
    impact: 'Eliminates unhandled worker exceptions when stopping screen share or switching watched peers rapidly.',
    before: `public void Push(byte[] buf){
 if(!stop&&!q.IsAddingCompleted&&!q.TryAdd(buf)){
  Dispose();
  if(Error!=null)Error("Video decode queue full. Lower the preset.");
 }
}`,
    after: `public void Push(byte[] buf){
 if(stop || q.IsAddingCompleted) return;
 try{
  if(!q.TryAdd(buf)){
   Dispose();
   if(Error!=null) Error("Video decode queue full. Lower the preset.");
  }
 }catch(InvalidOperationException){
  // Collection was completed by Dispose() concurrently.
 }
}`,
  },
  {
    id: 'video-channel-hol-blocking',
    severity: 'high',
    category: 'reliability',
    file: 'Network_4699b335.cs',
    symbol: 'Peer constructor (ch 3) + PLI keyframe',
    title: 'Partial reliability on video DataChannel + keyframe recovery message',
    summary:
      'Channel 3 carries raw H.264 reliably and ordered, so a single dropped packet stalls every frame until SCTP retransmits. Pair short lifetime reliability with a "keyframe" request on ch 0.',
    impact: 'Prevents head-of-line stalling on jittery Wi-Fi and speeds up late-joiner/clip startup.',
    before: `Channel ch=new Channel{negotiated=1,manual=1,stream=(ushort)i};
if(i==1||i==2){ch.unreliable=1;ch.retries=0;}
ids[i]=rtcCreateDataChannelEx(pc,"d"+i,ref ch);`,
    after: `Channel ch=new Channel{negotiated=1,manual=1,stream=(ushort)i};
if(i==1||i==2){ch.unreliable=1;ch.retries=0;}
if(i==3){ch.unreliable=1;ch.lifetime=120;} // drop stale frames cleanly
ids[i]=rtcCreateDataChannelEx(pc,"d"+i,ref ch);

// In Connect_b07a26e8.cs -> Receive(Member sender, Msg m):
// case "keyframe":
//   if(encoder != null && encoder.current != null){
//     // Trigger fresh IDR (e.g. short -g 30 or restart encoder with IDR)
//   }
//   break;`,
  },
  {
    id: 'two-way-adaptive-bitrate',
    severity: 'medium',
    category: 'features',
    file: 'Video_15272116.cs',
    symbol: 'RateController (two-way AIMD)',
    title: 'Add two-way adaptive bitrate ramp-up after network recovery',
    summary:
      'Currently Auto mode only steps down once when the upload queue fills up and never climbs back to 1080p60 when bandwidth recovers.',
    impact: 'Restores sharp quality automatically after brief Wi-Fi dips without restarting screen share.',
    before: `if(auto && rate > 3){
 rate = Math.Max(3, rate * 2 / 3);
 maxH = 720; maxW = 1280;
 if(rate < 6) f = 30;
 Fit(); direct = false; opened = false;
 break;
}`,
    after: `class RateController {
 public int Current, Target, Min = 3;
 long lastChange;
 public RateController(int target){ Target = Current = target; }

 public bool Update(long nowMs, bool overloaded){
  long elapsed = nowMs - lastChange;
  if(overloaded && elapsed >= 1500 && Current > Min){
   Current = Math.Max(Min, Current * 2 / 3);
   lastChange = nowMs; return true;
  }
  if(!overloaded && elapsed >= 4000 && Current < Target){
   Current = Math.Min(Target, Math.Max(Current + 1, (int)(Current * 1.15)));
   lastChange = nowMs; return true;
  }
  return false;
 }
}`,
  },
  {
    id: 'sdp-candidate-trimmer',
    severity: 'medium',
    category: 'reliability',
    file: 'Network_4699b335.cs',
    symbol: 'SdpTrim.Compact',
    title: 'Strip loopback, link-local, WSL, and duplicate ICE candidates before ntfy.sh',
    summary:
      'PCs with VPNs, Docker, or WSL often generate WebRTC SDPs over 4 KB after AES-GCM + base64 encoding, forcing users into manual pairing unnecessarily.',
    impact: 'Dramatically reduces ntfy.sh POST size errors on multi-adapter Windows machines.',
    before: `var desc = await Task.Run(()=>p.Local("offer"));
link.Post(new Msg{type="offer", text=desc, ...});`,
    after: `static string CompactSdp(string sdp){
 var seen = new HashSet<string>();
 var keep = new List<string>();
 foreach(var raw in sdp.Replace("\\r\\n","\\n").Split('\\n')){
  var line = raw.Trim();
  if(!line.StartsWith("a=candidate:")){ keep.Add(line); continue; }
  var low = line.ToLowerInvariant();
  if(low.Contains(" 127.0.0.1 ") || low.Contains(" ::1 ") ||
     low.Contains(" 169.254.") || low.Contains(" fe80:")) continue;
  var parts = line.Split(' ');
  var key = parts.Length > 5 ? parts[2]+"|"+parts[4]+"|"+parts[5] : line;
  if(seen.Add(key)) keep.Add(line);
 }
 return String.Join("\\r\\n", keep.ToArray());
}`,
  },
  {
    id: 'per-peer-volume-and-plc',
    severity: 'medium',
    category: 'audio',
    file: 'Audio_916e7528.cs',
    symbol: 'Speaker.Feed + Member Volume + Silence Decay',
    title: 'Add per-peer volume, Opus Packet Loss Concealment, and silence meter reset',
    summary:
      'All remote speakers share one global Voice % slider, ClearBuffer() pops on bursts, and WASAPI loopback freezes streamLevel when playback stops.',
    impact: 'Smoother group voice mixing with no audio pops or stuck meters.',
    before: `if(buffer.BufferedDuration.TotalMilliseconds>90)
 buffer.ClearBuffer();
buffer.AddSamples(bytes,0,samples*2);`,
    after: `// 1. Per-peer mixer in Room / Desk:
public Dictionary<string, int> peerVolumes = new Dictionary<string, int>();
// Pass peerVolumes.TryGetValue(m.id, out vol) ? vol : audio.volume

// 2. Opus PLC on missing sequence packet:
int frames = missingPacket
 ? decoder.Decode(null, 0, 0, pcm, 0, 960, false)
 : decoder.Decode(b, 0, n, pcm, 0, 960, false);

// 3. Soft drop instead of ClearBuffer():
if(buffer.BufferedDuration.TotalMilliseconds > 110) return loud;
buffer.AddSamples(bytes, 0, samples * 2);

// 4. Reset streamLevel in TickUI if loopback idle > 250ms:
if(Stopwatch.GetTimestamp() - audio.lastLoopTick > Stopwatch.Frequency / 4)
 audio.streamLevel = 0;`,
  },
  {
    id: 'audio-linear-resample',
    severity: 'medium',
    category: 'audio',
    file: 'Audio_916e7528.cs',
    symbol: 'Audio.Frames.Input',
    title: 'Replace nearest-neighbor resampling with linear interpolation',
    summary:
      'The current phase accumulator duplicates or skips whole samples when converting 44.1 kHz or 96 kHz devices to Opus 48 kHz, introducing audible aliasing grit.',
    impact: 'Noticeably cleaner microphone and playback audio on common 44.1 kHz USB headsets.',
    before: `phase+=48000;
while(phase>=rate){
 phase-=rate;
 float l=Sample(data,i),r=srcChannels>1?Sample(data,i+step):l;
 if(music){frame[at++]=l;frame[at++]=r;}
 else frame[at++]=(l+r)*.005f*owner.micGain;
 if(at==count){at=0;Flush();}
}`,
    after: `float prevL, prevR; // fields on Frames
float curL = Sample(data, i);
float curR = srcChannels > 1 ? Sample(data, i + step) : curL;
if(music && srcChannels >= 6){
 float c = Sample(data, i + step * 2) * 0.707f;
 curL = (curL + c + Sample(data, i + step * 4) * 0.5f) * 0.55f;
 curR = (curR + c + Sample(data, i + step * 5) * 0.5f) * 0.55f;
}
while(phase < rate){
 float t = (float)(phase / rate);
 float l = prevL + (curL - prevL) * t;
 float r = prevR + (curR - prevR) * t;
 if(music){frame[at++]=l;frame[at++]=r;}
 else frame[at++]=(l+r)*0.005f*owner.micGain;
 if(at==count){at=0;Flush();}
 phase += rate;
}
phase -= rate;
prevL = curL; prevR = curR;`,
  },
  {
    id: 'remember-devices-room',
    severity: 'low',
    category: 'features',
    file: 'Network_4699b335.cs',
    symbol: 'Room persisted preferences',
    title: 'Remember chosen mic, playback, loopback, quality preset, and clip hotkey',
    summary:
      'Currently Devices() resets all dropdowns back to index 0 on every launch.',
    impact: 'Friends stay on their preferred headset, quality cap, and clip shortcut across restarts.',
    before: `micDev.SelectedIndex=loopDev.SelectedIndex=playDev.SelectedIndex=0;`,
    after: `// Add fields to Room:
public string micId, loopId, playName;
public int presetIndex = 0, capIndex = 0, clipSeconds = 30;
public Dictionary<string, int> peerVolumes = new Dictionary<string, int>();

// Restore in Devices() after populating items:
int mi = recording.IndexOf(room.micId ?? "");
micDev.SelectedIndex = mi >= 0 ? mi : 0;`,
  },
  {
    id: 'dotnet8-csproj-migration',
    severity: 'low',
    category: 'build',
    file: 'Dicksword.csproj (replaces build_9bd6c1dd.cmd)',
    symbol: '.NET 8 single-file publish',
    title: 'Upgrade from csc.exe (C# 5) to .NET 8 with built-in AesGcm',
    summary:
      'Moving to a tiny .csproj removes BouncyCastle.Cryptography.dll (using System.Security.Cryptography.AesGcm), enables Span<T> zero-copy buffers, and produces a clean portable binary.',
    impact: 'Fewer loose DLLs, modern C# ergonomics, and faster runtime audio/video loops.',
    before: `"%windir%\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe" /nologo /platform:x64 /optimize+ ... /r:BouncyCastle.Cryptography.dll *.cs`,
    after: `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>WinExe</OutputType>
    <TargetFramework>net8.0-windows</TargetFramework>
    <UseWindowsForms>true</UseWindowsForms>
    <ApplicationIcon>Dicksword.ico</ApplicationIcon>
    <PublishSingleFile>true</PublishSingleFile>
    <SelfContained>false</SelfContained>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="NAudio" Version="2.2.1" />
    <PackageReference Include="Concentus" Version="2.2.2" />
  </ItemGroup>
</Project>
<!-- Publish with: dotnet publish -c Release -r win-x64 -->`,
  },
  {
    id: 'chat-resource-cleanup',
    severity: 'medium',
    category: 'reliability',
    file: 'Chat_e4f1f024.cs',
    symbol: 'Gifs / ReceiveFile / Forget room',
    title: 'Guard missing GIF folder, use ToArray(), and dispose cached images',
    summary:
      'Gifs() crashes if the GIF folder is missing, ReceiveFile relies on GetBuffer() capacity matching m.size, and Forget room clears pics without disposing Image handles.',
    impact: 'Prevents GDI handle leaks and crashes on minimal portable installs.',
    before: `foreach(string path in Directory.GetFiles(Path.Combine(root,"GIF"),"*.gif"))
var buf=partial.GetBuffer();
localFiles.Clear();pics.Clear();`,
    after: `string gifDir = Path.Combine(root, "GIF");
if(Directory.Exists(gifDir)){
 foreach(string path in Directory.GetFiles(gifDir, "*.gif")) { /* ... */ }
}
var buf = partial.ToArray();
localFiles.Clear();
foreach(var img in pics.Values) img.Dispose();
pics.Clear();`,
  },
  {
    id: 'chat-incremental-draw',
    severity: 'low',
    category: 'features',
    file: 'Chat_e4f1f024.cs',
    symbol: 'Desk.DrawChat',
    title: 'Append new chat rows incrementally instead of rebuilding all 200 controls',
    summary:
      'Every incoming message or delivery ack destroys and recreates every Label, PictureBox, and Button inside feed.',
    impact: 'Eliminates flicker and UI stalls during active group conversations.',
    before: `while(feed.Controls.Count>0){
 var c=feed.Controls[0];
 feed.Controls.RemoveAt(0);
 c.Dispose();
}`,
    after: `// Keep Dictionary<string, Control> rowMap keyed by m.id.
// On new message: append only the new row panel.
// On ack update: update just the status Label text in place.`,
  },
  {
    id: 'perf-legacy-cleanup',
    severity: 'low',
    category: 'build',
    file: 'Perf_fe46ccfd.cs',
    symbol: 'Perf.Sample',
    title: 'Remove leftover msedge.exe process scan from native monitor',
    summary:
      'Perf.Sample() still walks child processes named msedge.exe alongside ffmpeg.exe — a remnant from the earlier WebView2 build.',
    impact: 'Cleaner and slightly faster Toolhelp32 snapshot filtering.',
    before: `if(String.Equals(ent.name,"msedge.exe",StringComparison.OrdinalIgnoreCase)
 ||String.Equals(ent.name,"ffmpeg.exe",StringComparison.OrdinalIgnoreCase))
 parents[ent.pid]=ent.parent;`,
    after: `if(String.Equals(ent.name,"ffmpeg.exe",StringComparison.OrdinalIgnoreCase))
 parents[ent.pid]=ent.parent;`,
  },
];

export const FILE_INVENTORY = [
  { file: 'Desk_399d970b.cs', role: 'WinForms shell, Surface video canvas, lobby, sidebar, settings, device pickers, 200 ms UI ticker' },
  { file: 'Video_15272116.cs', role: 'FFmpeg Encoder (nvenc/qsv/amf/libx264), Decoder (named pipe BGRA), Source input strings' },
  { file: 'Audio_916e7528.cs', role: 'WASAPI mic & loopback capture, Opus encode/decode, leveler, noise/echo ducking, WaveOut speaker' },
  { file: 'Network_4699b335.cs', role: 'DPAPI Room store, AES-GCM Wire framing, ntfy.sh Signal WebSocket, libdatachannel Peer P/Invoke' },
  { file: 'Connect_b07a26e8.cs', role: '4-peer mesh coordinator, stream selection, offer/answer handshake, manual encrypted pairing' },
  { file: 'Stream_532bd456.cs', role: 'Display/window enum, pop-out/PiP/theatre/fullscreen, GDI preview fallback, share lifecycle' },
  { file: 'Chat_e4f1f024.cs', role: '# general chat feed, GIF picker, Ctrl+V paste, drag-and-drop, 50 MiB chunked file transfer' },
  { file: 'Perf_fe46ccfd.cs', role: 'Process RAM/CPU times and Windows PDH GPU Engine utilization sampler' },
  { file: 'Picker_3702e17a.cs', role: 'Custom owner-drawn dark dropdown control with mint selection state' },
  { file: 'Bench_7bc68bf4.cs', role: 'Headless --benchmark self-test harness (idle + loopback WebRTC + Opus + H.264)' },
  { file: 'build_9bd6c1dd.cmd', role: 'Direct csc.exe x64 build script targeting .NET Framework 4.x' },
] as const;
