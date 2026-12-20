using System;
using System.Drawing;
using System.Windows.Forms;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Net;
using System.Text;
using NAudio.Wave;
using NAudio.CoreAudioApi;
[assembly:System.Reflection.AssemblyTitle("Dicksword Native")]
[assembly:System.Reflection.AssemblyVersion("5.0.0.0")]
class Surface:Control{
 public Surface(){DoubleBuffered=true;Dock=DockStyle.Fill;BackColor=Color.FromArgb(4,6,9);ForeColor=Color.LightSteelBlue;Text="Ready to share";ResizeRedraw=true;}
 public bool swapped;
 Bitmap mine,theirs;
 public Bitmap Exchange(Bitmap next,bool self){lock(this){Bitmap old=self?mine:theirs;if(self)mine=next;else theirs=next;return old;}}
 public void Video(Bitmap img,bool self){lock(this){if(self){if(mine!=null)mine.Dispose();mine=img;}else{if(theirs!=null)theirs.Dispose();theirs=img;}}}
 protected override void OnPaint(PaintEventArgs e){
 lock(this){Bitmap main=theirs==null||swapped&&mine!=null?mine:theirs;
 if(main==null){TextRenderer.DrawText(e.Graphics,Text,Font,ClientRectangle,ForeColor,TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter);return;}
 e.Graphics.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.Low;
 double s=Math.Min(Width/(double)main.Width,Height/(double)main.Height);
 int w=(int)(main.Width*s),h=(int)(main.Height*s);
 e.Graphics.DrawImage(main,new Rectangle((Width-w)/2,(Height-h)/2,w,h));
 if(mine!=null&&theirs!=null){var small=main==mine?theirs:mine;w=Width/4;h=w*small.Height/small.Width;e.Graphics.DrawImage(small,new Rectangle(Width-w-12,Height-h-12,w,h));}
 }}
}
partial class Desk:Form {
 static Color dark=Color.FromArgb(7,9,13),panel=Color.FromArgb(15,18,25),tile=Color.FromArgb(28,34,45),mint=Color.FromArgb(143,238,203);
 static string root=AppDomain.CurrentDomain.BaseDirectory;
 
 static bool bench;
 [DllImport("user32.dll")]static extern bool SetProcessDPIAware();
 [DllImport("dwmapi.dll")]static extern int DwmSetWindowAttribute(IntPtr h,int key,ref int val,int bytes);
 static void Dark(Form window){try{int on=1;DwmSetWindowAttribute(window.Handle,20,ref on,4);}catch{}}
 [STAThread] static void Main(string[] args){
 SetProcessDPIAware();Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
 ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
 bench=args.Length>0&&args[0]=="--benchmark";
 bool fresh;using(var unique=new Mutex(true,bench?"DickswordTest5":"DickswordNative5",out fresh)){
 if(!fresh)return;
 Application.ThreadException+=(s,e)=>{if(!bench)MessageBox.Show(e.Exception.Message,"Dicksword");};
 using(var form=new Desk())Application.Run(form);
 }
 }
 Room room;Audio audio=new Audio();
 Splitter horizontal;
 Panel center=new Panel(),lobby=new Panel(),chat=new Panel(),lounge=new Panel(),nav=new Panel();
 FlowLayoutPanel feed=Flow(),tools=Flow(),sidebar=Flow(),inputs=Flow(),composer=Flow();
 Label status=Txt("Ready",310),note=Txt("",550),members=Txt("",182),title=Txt("",182),info=Txt("",600),stats=Txt("",550),meter=Txt("",440),ack=Txt("",170);
 TextBox name=Box("Player",250),roomName=Box("Our room",250),code=Box("",255),draft=Box("",380),relay=Box("",260);
 Button loungeTab,joinVoice,mic,share,invite,retry,manual,musicMute,chatTab;
 Picker mode=List("Open mic","Voice activation","Push to talk","Push to mute"),keys=List("F8","Mouse 4","Mouse 5","Middle mouse","Left Ctrl","Left Alt","F4","F6","F7","F9","F10","F11","F12"),micDev=List("Default microphone"),playDev=List("Windows default"),loopDev=List("Default playback audio"),quality=List(Encoder.Names),codec=List("Auto","h264_nvenc","h264_qsv","h264_amf","libx264"),source=List(),cap=List("Preset","3","5","8","12","16","25","35");
 CheckBox leveling=Check("Level quiet voices",true),sound=Check("Share playback audio",true),monitor=Check("Hear myself",false),deaf=Check("Deafen",false),noise=Check("Noise reduction",true),echo=Check("Echo reduction",true);
 List<string> recording=new List<string>(),outputs=new List<string>();
 Surface video=new Surface();Form player;bool full,cinema;Rectangle saved;FormWindowState oldState;Splitter split;
 bool voice,other,online,closing,perf,perfBusy;int unread;long rx,tx,last,clock;int ping,previousCount;long frameTime;string videoRate="";
 volatile bool micTalk;
 System.Windows.Forms.Timer timer=new System.Windows.Forms.Timer{Interval=200};
 static Label Txt(string t,int width){return new Label{Text=t,Width=width,Height=30,TextAlign=ContentAlignment.MiddleLeft,ForeColor=Color.FromArgb(188,203,222),AutoEllipsis=true,Margin=new Padding(4,3,4,3)};}
 static TextBox Box(string t,int width){return new TextBox{Text=t,Width=width,BackColor=tile,ForeColor=Color.White,BorderStyle=BorderStyle.FixedSingle,Margin=new Padding(5,9,5,5)};}
 static CheckBox Check(string text,bool value){return new CheckBox{Text=text,Checked=value,Height=32,AutoSize=true,Margin=new Padding(8,11,8,6)};}
 static Picker List(params string[] items){var b=new Picker();b.Items.AddRange(items);if(items.Length>0)b.SelectedIndex=0;return b;}
 static FlowLayoutPanel Flow(){return new FlowLayoutPanel{BackColor=panel,Padding=new Padding(6),AutoScroll=true};}
 static Button Btn(string text,Action click,bool accent=false){
 var b=new Button{Text=text,AutoSize=true,AutoSizeMode=AutoSizeMode.GrowAndShrink,FlatStyle=FlatStyle.Flat,BackColor=accent?mint:tile,ForeColor=accent?dark:Color.White,Padding=new Padding(8,4,8,4),Margin=new Padding(4),Cursor=Cursors.Hand};
 b.FlatAppearance.BorderSize=0;b.Click+=(s,e)=>{try{click();}catch(Exception x){if(!bench)MessageBox.Show(x.Message,"Dicksword");}};return b;
 }
 static Control Row(string text,Control c){var f=Flow();f.AutoScroll=false;f.Padding=Padding.Empty;f.Width=Math.Max(180,c.Width+18);f.Height=63;f.FlowDirection=FlowDirection.TopDown;f.WrapContents=false;var l=Txt(text,f.Width-6);l.Height=19;f.Controls.Add(l);f.Controls.Add(c);return f;}
 static Control Slider(string text,int min,int max,int val,Action<int> change){
 var bar=new TrackBar{Minimum=min,Maximum=max,Value=val,TickStyle=TickStyle.None,Width=150,Height=29,AutoSize=false};var f=Row(text+" · "+val,bar);
 bar.ValueChanged+=(s,e)=>{f.Controls[0].Text=text+" · "+bar.Value;change(bar.Value);};return f;
 }
 void UI(Action a){if(closing||IsDisposed)return;try{if(InvokeRequired)BeginInvoke(a);else a();}catch(InvalidOperationException){}}
 void Note(string s){UI(()=>note.Text=s);}
 Desk(){
 if(bench){Opacity=0;ShowInTaskbar=false;}Text="Dicksword  •  Native";Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);BackColor=dark;ForeColor=Color.White;Font=new Font("Segoe UI",10);MinimumSize=new Size(860,610);ClientSize=new Size(1200,784);StartPosition=FormStartPosition.CenterScreen;KeyPreview=true;
 var top=new Panel{Dock=DockStyle.Top,Height=62,Padding=new Padding(12,7,12,7)};
 var mark=new PictureBox{Image=Image.FromFile(Path.Combine(root,"mark.png")),SizeMode=PictureBoxSizeMode.Zoom,Dock=DockStyle.Left,Width=52};
 var brand=Txt(" Dicksword",176);brand.Font=new Font("Segoe UI",16,FontStyle.Bold);brand.Dock=DockStyle.Left;brand.ForeColor=Color.White;
 var watch=Btn("∿  Performance",()=>{perf=!perf;stats.Visible=perf;last=0;});watch.Dock=DockStyle.Right;
 stats.Dock=DockStyle.Right;stats.Width=405;stats.Visible=false;stats.Font=new Font("Segoe UI",9);stats.ForeColor=mint;
 status.Dock=DockStyle.Fill;status.ForeColor=mint;top.Controls.AddRange(new Control[]{status,brand,mark,stats,watch});
 note.Dock=DockStyle.Bottom;note.Height=36;note.Padding=new Padding(14,0,0,0);note.ForeColor=Color.PeachPuff;
 center.Dock=DockStyle.Fill;nav.Dock=DockStyle.Left;nav.Width=222;nav.Padding=new Padding(8,0,10,0);
 horizontal=new Splitter{Dock=DockStyle.Left,Width=6,MinSize=95,MinExtra=540,BackColor=tile};Controls.AddRange(new Control[]{center,horizontal,nav,top,note});
 center.Controls.AddRange(new Control[]{lobby,chat,lounge});lobby.Dock=chat.Dock=lounge.Dock=DockStyle.Fill;
 sidebar.Dock=DockStyle.Fill;sidebar.FlowDirection=FlowDirection.TopDown;sidebar.WrapContents=false;nav.Controls.Add(sidebar);
 title.Font=new Font("Segoe UI",13,FontStyle.Bold);title.ForeColor=Color.White;title.Height=50;members.Height=106;
 name.MaxLength=24;roomName.MaxLength=32;draft.MaxLength=1000;
 var card=Flow();card.Width=440;card.Height=487;card.Padding=new Padding(22);card.FlowDirection=FlowDirection.TopDown;card.WrapContents=false;
 var heading=Txt("Your private room",355);heading.Font=new Font("Segoe UI",18,FontStyle.Bold);heading.Height=54;heading.ForeColor=Color.White;
 card.Controls.AddRange(new Control[]{heading,Row("Your name",name),Row("Room name",roomName),Btn("Create room",()=>Create(true),true),Row("Or enter a native invite code",code),Btn("Join room",()=>Create(false)),Btn("Solo test",Solo),Txt("Up to 4 people · share your code privately.",360)});
 lobby.Controls.Add(card);lobby.Resize+=(s,e)=>card.Location=new Point(Math.Max(0,(lobby.Width-card.Width)/2),Math.Max(0,(lobby.Height-card.Height)/2));
 chatTab=Btn("#    general",ShowChat);joinVoice=Btn("Join voice",ToggleVoice,true);
 invite=Btn("Copy invite",CopyInvite);retry=Btn("Reconnect",Connect);manual=Btn("Manual setup",Manual);
 sidebar.Controls.AddRange(new Control[]{title,Txt("TEXT",170),chatTab,Txt("VOICE",170),loungeTab=Btn("◉    Lounge",ShowVoice),joinVoice,Txt("MEMBERS",170),members,invite,retry,manual,Btn("Room settings",Options)});
 foreach(Control item in sidebar.Controls)if(item is Button){item.AutoSize=false;item.Width=177;item.Height=36;if(item is Button)((Button)item).TextAlign=ContentAlignment.MiddleLeft;}BuildVoice();BuildChat();
 KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Escape){if(full)Full();else if(cinema)Theatre();}};
 tools.WrapContents=false;tools.AutoScroll=true;tools.Height=64;
 timer.Tick+=(s,e)=>TickUI();
 Shown+=(s,e)=>{Dark(this);
 if(bench){StartBench();return;}
 try{room=Room.Load();if(room!=null){if(String.IsNullOrEmpty(room.key))room.key=Wire.Id();EnterRoom();Persist();if(!String.IsNullOrEmpty(room.key))Connect();}else Home();}
 catch(Exception ex){Home();Note("Room load error: "+ex.Message);}
 timer.Start();
 };
 FormClosing+=(s,e)=>{closing=true;timer.Stop();CloseNetwork();StopVideo();audio.Dispose();if(player!=null)player.Close();};
 }
 void Home(){horizontal.Visible=nav.Visible=chat.Visible=lounge.Visible=false;lobby.Visible=true;status.Text="Ready";}
 void Solo(){room=new Room{name=name.Text,title="Solo",owner=true,key=Wire.Id()};solo=true;EnterRoom();ToggleVoice();}
 bool solo;
 void Create(bool owner){nonce=null;
 string key=owner?Wire.Id():code.Text.Trim().Replace("DS5-","");
 if(Wire.Raw(key).Length!=16)throw new Exception("Paste the complete DS5 invite.");
 room=new Room{owner=owner,key=key,name=name.Text.Trim(),title=roomName.Text.Trim()};solo=false;Persist();EnterRoom();if(!owner)Connect();else CopyInvite();
 }
 void Persist(){if(!solo&&!bench&&room!=null)room.Save();}
 void EnterRoom(){horizontal.Visible=nav.Visible=true;lobby.Visible=false;ShowChat();UpdateRoom();if(!bench)Devices();}
 void CopyInvite(){if(solo)return;Clipboard.SetText("DS5-"+room.key);Note("Invite copied. The reusable code lets anyone join. Send it privately. Keep this window open.");if(link==null)Connect();}
 void ShowChat(){chatTab.BackColor=Color.FromArgb(25,60,58);loungeTab.BackColor=tile;if(cinema)Theatre();chat.Visible=true;lounge.Visible=false;unread=0;chatTab.Text="#    general";DrawChat();}
 void ShowVoice(){chatTab.BackColor=tile;loungeTab.BackColor=Color.FromArgb(25,60,58);chat.Visible=false;lounge.Visible=true;}
 void ToggleVoice(){
 voice=!voice;if(!voice){StopVideo();audio.Dispose();monitor.Checked=false;mic.Text="Enable mic";if(cinema)Theatre();ShowChat();}
 else ShowVoice();
 if(!voice){foreach(var m in activeMembers){m.player.Reset();m.videoHeader=null;}Streams();}Send(new Msg{type="voice",flag=voice});RefreshPeers();
 }
 bool Active{get{return voice&&online&&other;}}
 void UpdateRoom(){
 if(encoder==null)info.Text=!voice?"Join voice to share a screen.":Active?"Pop out to resize from any edge. Select a playback device for stream audio.":"Waiting for others. Your preview stays local.";
 if(room==null)return;title.Text=room.title;if(!online)members.Text=room.name+"  ·  You"+(voice?"  ◉":"")+"\r\nWaiting for others";
 joinVoice.Text=voice?"Leave voice":"Join voice";invite.Visible=!solo&&activeMembers.Length<3;manual.Visible=retry.Visible=!online&&!solo;
 status.Text=solo?"Local test":online?((activeMembers.Length+1)+" / 4 online"+(Active?"    •    Voice":"")):"Room open";
 mic.Enabled=share.Enabled=voice;share.Text=encoder!=null?"Stop sharing":Active?"Share screen":"Preview screen";
 if(!Active&&micTalk){micTalk=false;audio.sending=audio.playing=false;StopVideo();audio.Reset();}
 if(Active&&!micTalk){if(encoder!=null)StopVideo();if(monitor.Checked){monitor.Checked=false;audio.Stop(false);mic.Text="Enable mic";}}
 micTalk=Active;audio.sending=audio.playing=Active;monitor.Enabled=!Active&&voice;
 }
 void Options(){
 using(var d=new Form{Text="Room settings",Icon=Icon,Size=new Size(470,415),StartPosition=FormStartPosition.CenterParent,BackColor=panel,ForeColor=Color.White,Font=Font}){
 var f=Flow();f.Dock=DockStyle.Fill;f.FlowDirection=FlowDirection.TopDown;f.WrapContents=false;var n=Box(room.name,240);n.MaxLength=24;
 f.Controls.AddRange(new Control[]{Row("Display name",n),Row("Optional TURN URL · session only",relay),Txt("turn:user:password@host:3478",380),Btn("Save",()=>{room.name=n.Text;Persist();Send(new Msg{type="hello",name=n.Text,flag=voice,owner=room.owner,info=room.title});RefreshPeers();d.Close();},true),Btn(solo?"Back to home":"Forget this room",()=>{
 if(!solo&&MessageBox.Show("Remove this PC's pairing and chat history?","Forget room",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
 if(voice)ToggleVoice();CloseNetwork();if(!solo)Room.Store("null");localFiles.Clear();pics.Clear();room=null;solo=false;Home();d.Close();})});d.Controls.Add(f);d.ShowDialog(this);f.Controls.Remove(relay);}
 }
 void Devices(){if(encoder!=null){Note("Stop sharing before refreshing devices.");return;}
 micDev.Items.Clear();loopDev.Items.Clear();playDev.Items.Clear();recording.Clear();outputs.Clear();
 micDev.Items.Add("Default microphone");loopDev.Items.Add("Default playback audio");playDev.Items.Add("Windows default");recording.Add("");outputs.Add("");
 try{using(var mm=new MMDeviceEnumerator()){
 foreach(var d in mm.EnumerateAudioEndPoints(DataFlow.Capture,DeviceState.Active)){recording.Add(d.ID);micDev.Items.Add(d.FriendlyName);}
 foreach(var d in mm.EnumerateAudioEndPoints(DataFlow.Render,DeviceState.Active)){outputs.Add(d.ID);loopDev.Items.Add(d.FriendlyName);}
 }for(int i=0;i<WaveOut.DeviceCount;i++)playDev.Items.Add(WaveOut.GetCapabilities(i).ProductName);}catch(Exception ex){Note(ex.Message);}
 micDev.SelectedIndex=loopDev.SelectedIndex=playDev.SelectedIndex=0;Sources();
 }
 void BuildVoice(){
 video.DoubleClick+=(s,e)=>Full();
 var wrap=new Panel{Dock=DockStyle.Bottom,Height=301,BackColor=panel};split=new Splitter{Dock=DockStyle.Bottom,Height=6,BackColor=tile,MinSize=133,MinExtra=156};
 lounge.Controls.AddRange(new Control[]{video,split,wrap});
 meter.Dock=DockStyle.Top;meter.ForeColor=mint;meter.Height=26;tools.Dock=DockStyle.Top;tools.Height=50;tools.Padding=Padding.Empty;
 inputs.Dock=DockStyle.Fill;info.Dock=DockStyle.Top;info.Height=32;info.ForeColor=mint;
 wrap.Controls.AddRange(new Control[]{inputs,meter,info,tools});
 mic=Btn("Enable mic",ToggleMic);share=Btn("Share screen",ToggleShare,true);musicMute=Btn("Mute stream",()=>{audio.silence=!audio.silence;musicMute.Text=audio.silence?"Unmute stream":"Mute stream";});
 tools.Controls.AddRange(new Control[]{mic,share,musicMute,Btn("Pop out ↗",()=>Pop(false)),Btn("PiP",()=>Pop(true)),Btn("Theatre",Theatre),Btn("Fullscreen",Full),Btn("Swap",()=>{video.swapped=!video.swapped;video.Invalidate();})});
 source.Width=215;loopDev.Width=225;micDev.Width=215;
 inputs.Controls.AddRange(new Control[]{Row("Watching",watchingList),Row("Screen or window",source),Row("Quality",quality),Row("Encoder",codec),Row("Upload cap · Mbps",cap),Btn("Refresh devices",Devices),sound,Row("Capture playback from",loopDev),Row("Play call through",playDev),deaf,Row("Microphone",micDev),Row("Activation",mode),Row("Hold key",keys),Btn("Mic access",()=>Process.Start("ms-settings:privacy-microphone")),monitor,noise,echo,leveling,
 Slider("Mic %",0,200,100,x=>audio.micGain=x),Slider("Threshold dB",-70,-10,-42,x=>audio.threshold=x),Slider("Release ms",50,1000,250,x=>audio.hold=x),Slider("Voice %",0,300,100,x=>audio.volume=x),Slider("Stream %",0,300,100,x=>audio.sound=x),
 Btn("Disconnect mic",()=>{audio.Stop(false);mic.Text="Enable mic";monitor.Checked=false;})});
 watchingList.SelectedIndexChanged+=(s,e)=>{if(!changing)WatchMember(watchingList.SelectedItem as Member??Array.Find(activeMembers,m=>m.videoHeader!=null));};audio.Error=Note;audio.Send=(ch,b,n)=>{foreach(var m in activeMembers)if(m.talking&&m.p.Pending(ch)<12000)m.p.Send(ch,b,n);};
 mode.SelectedIndexChanged+=(s,e)=>audio.mode=mode.SelectedIndex;
 keys.SelectedIndexChanged+=(s,e)=>audio.key=(new[]{119,5,6,4,162,164,115,117,118,120,121,122,123})[keys.SelectedIndex];
 micDev.SelectedIndexChanged+=(s,e)=>{if(audio.Mic){audio.Stop(false);mic.Text="Enable mic";monitor.Checked=false;}};
 playDev.SelectedIndexChanged+=(s,e)=>{audio.output=playDev.SelectedIndex-1;audio.Reset();foreach(var m in activeMembers)m.player.Reset();};
 monitor.CheckedChanged+=(s,e)=>{if(monitor.Checked&&!audio.Mic)ToggleMic();audio.monitor=monitor.Checked&&audio.Mic&&!Active;};
 leveling.CheckedChanged+=(s,e)=>audio.normalize=leveling.Checked;deaf.CheckedChanged+=(s,e)=>audio.deaf=deaf.Checked;noise.CheckedChanged+=(s,e)=>audio.noise=noise.Checked;echo.CheckedChanged+=(s,e)=>audio.echo=echo.Checked;
 info.Text="Join voice to share. Pop out to resize freely from any edge.";
 }
 void ToggleMic(){
 if(!voice)return;
 try{if(audio.Mic)audio.muted=!audio.muted;else{audio.Start(false,recording[micDev.SelectedIndex]);audio.muted=false;}mic.Text=audio.muted?"Unmute mic":"Mute mic";}
 catch(Exception e){monitor.Checked=false;Note("Mic unavailable. Use Mic access and check Windows desktop permissions. "+e.Message);}
 }
 void TickUI(){
 if(room==null)return;
 clock++;if(clock%5==0&&online)Send(new Msg{type="ping",at=Stopwatch.GetTimestamp()});
 if(voice){var dec=receiver??preview;
 if(dec!=null&&clock%5==0){long now=Stopwatch.GetTimestamp();int cnt=dec.frames;
 if(frameTime>0&&cnt>=previousCount)videoRate=String.Format("   •   {0} × {1}  {2:0} fps",dec.width,dec.height,(cnt-previousCount)*Stopwatch.Frequency/(double)(now-frameTime));
 previousCount=cnt;frameTime=now;}else if(dec==null){videoRate="";frameTime=0;}
 meter.Text=(audio.Mic?(audio.live?"Live":"Gated")+"  "+audio.voiceLevel+"%":"Mic off")+"     •     "+(audio.Music?"Playback "+audio.streamLevel+"%":"Playback off")+"     •     "+ping+" ms RTT"+videoRate;}
 if(perf&&!perfBusy&&(clock%10==0||last==0)){
 perfBusy=true;long a=0,b=0,now=Stopwatch.GetTimestamp();foreach(var m in activeMembers){a+=Interlocked.Read(ref m.p.up);b+=Interlocked.Read(ref m.p.down);}
 double scale=last==0?0:Stopwatch.Frequency*8.0/1000000/(now-last);
 var rates=String.Format("   ↓ {0:0.00}   ↑ {1:0.00} Mbps",Math.Max(0,b-rx)*scale,Math.Max(0,a-tx)*scale);tx=a;rx=b;last=now;
 Task.Run(delegate{try{var m=Wire.Read<Dictionary<string,object>>(Perf.Sample());UI(()=>stats.Text="RAM "+Metric(m,"ram")+" MB    CPU "+Metric(m,"cpu")+"%    GPU "+Metric(m,"gpu")+"%"+rates);}finally{UI(()=>perfBusy=false);}});
 }
 if(!solo&&retryAt!=0&&DateTime.UtcNow.Ticks>retryAt){retryAt=0;Connect();}
 }
 static string Metric(Dictionary<string,object> m,string key){return m.ContainsKey(key)&&m[key]!=null?m[key].ToString():"–";}
}

