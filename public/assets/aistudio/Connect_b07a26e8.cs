using System;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Collections.Generic;
using System.Linq;
partial class Desk{
 class Member{
 public Peer p;public string id,name="Joining…",session;
 public volatile bool talking,up;public Audio player=new Audio();public volatile byte[] videoHeader;
 public override string ToString(){return name;}
 }
 readonly Dictionary<string,Member> group=new Dictionary<string,Member>();
 volatile Member[] activeMembers=new Member[0];
 volatile Member watching;volatile Peer filePeer;volatile byte[] currentHeader;
 string nonce;Signal link;long retryAt;
 Peer peer;
 readonly Picker watchingList=List("Auto · first stream");
 bool changing;
 void RefreshPeers(){
 activeMembers=group.Values.Where(v=>v.up).ToArray();online=activeMembers.Length!=0;other=activeMembers.Any(v=>v.talking);
 peer=online?activeMembers[0].p:null;
 string text=room.name+"  ·  You"+(voice?"  ◉":"");
 foreach(var m in activeMembers)text+="\r\n"+m.name+(m.talking?"  ◉":"");
 if(!online)text+="\r\nWaiting for others";
 members.Text=text;
 UpdateRoom();
 }
 void Streams(){
 changing=true;watchingList.Items.Clear();watchingList.Items.Add("Auto · first stream");Member first=null;
 foreach(var m in activeMembers)if(m.talking&&m.videoHeader!=null){if(first==null)first=m;watchingList.Items.Add(m);}
 int selected=watching==null?-1:watchingList.Items.IndexOf(watching);
 watchingList.SelectedIndex=Math.Max(0,selected);changing=false;
 if(selected<0)WatchMember(first);
 }
 void WatchMember(Member selected){
 if(watching==selected)return;
 watching=null;StopIncoming();watching=selected;
 if(selected!=null&&selected.videoHeader!=null)IncomingVideo(selected.videoHeader);
 }
 void Send(Msg m){foreach(var v in activeMembers)v.p.Send(m);}
 void SendVideo(byte[] b,int n){
 if(b[0]==1)currentHeader=b;else if(b[0]==2)currentHeader=null;
 foreach(var m in activeMembers)if(m.talking)m.p.Send(3,b,n);
 }
 int VideoPending(){int max=0;foreach(var v in activeMembers)if(v.talking)max=Math.Max(v.p.Pending(3),max);return max;}
 void Release(Member m){m.up=false;m.talking=false;m.player.playing=false;Task.Run(()=>{m.player.Dispose();m.p.Dispose();});}
 void CloseNetwork(){
 retryAt=0;var l=link;link=null;if(l!=null)l.Dispose();
 var all=group.Values.ToArray();group.Clear();activeMembers=new Member[0];watching=null;currentHeader=null;peer=null;online=other=micTalk=false;audio.sending=audio.playing=false;
 foreach(var m in all)Release(m);AbortTransfer();
 }
 void Drop(Member m,string msg){
 if(closing||!group.ContainsValue(m))return;
 group.Remove(m.id);if(filePeer==m.p)AbortTransfer();Release(m);RefreshPeers();Streams();Note(msg);
 if(link!=null&&group.Count<3)retryAt=DateTime.UtcNow.AddSeconds(8).Ticks;
 }
 void Connect(){
 if(solo||room==null)return;
 if(link!=null){var previous=link;link=null;previous.Dispose();}
 if(nonce==null)nonce=Wire.Id();
 var conn=link=new Signal(room.key);
 if(!online)status.Text="Finding room members…";
 conn.Receive=m=>UI(()=>{if(link==conn)SignalIn(m);});
 conn.Error=e=>UI(()=>{if(link!=conn)return;link=null;conn.Dispose();Note(e+"  Retrying in 30 seconds.");retryAt=DateTime.UtcNow.AddSeconds(30).Ticks;});
 retryAt=DateTime.UtcNow.AddSeconds(25).Ticks;Task.Run(()=>conn.Run());
 }
 void Announce(string type,string target){
 if(link!=null)link.Post(new Msg{type=type,id=room.device,token=target,info=nonce});
 }
 void SignalIn(Msg m){
 if(m.type=="ready"){retryAt=0;if(!online)status.Text="Room open";Announce("present",null);return;}
 if(m.id==null||m.id.Length!=22||m.id==room.device||m.token!=null&&m.token!=room.device||m.info==null||m.info.Length!=22)return;
 Member prior;group.TryGetValue(m.id,out prior);
 if(prior!=null&&prior.session!=m.info&&m.type=="present"&&!prior.up){Drop(prior,"Rejoining…");prior=null;}
 if(prior!=null){
 if(m.type=="answer"&&prior.session==m.info&&!prior.up&&m.name==nonce)try{prior.p.Remote("answer",m.text);}catch(Exception e){Drop(prior,e.Message);}
 return;
 }
 if(group.Count>=3){Note("Room limit reached · 4 people.");return;}
 bool owner=String.CompareOrdinal(room.device,m.id)<0;
 if(m.type=="present"||m.type=="here"){
 if(owner)Handshake(m,true);else if(m.type=="present")Announce("here",m.id);
 }else if(m.type=="offer"&&!owner&&m.name==nonce)Handshake(m,false);
 }
 Member NewPeer(string id,string session){
 var m=new Member{id=id,session=session,p=new Peer(false,relay.Text)};
 var p=m.p;m.player.returnPath=audio;group.Add(id,m);
 p.Opened=()=>UI(()=>{if(!group.ContainsValue(m))return;m.up=true;
 p.Send(new Msg{type="hello",id=room.device,name=room.name,info=room.title,flag=voice,owner=room.owner});
 RefreshPeers();Note("Connected · native WebRTC");
 foreach(var item in room.log)if(item.mine&&item.pending&&(item.targets==null||item.targets.Contains(id)))p.Send(item);
 });
 p.Lost=()=>UI(()=>Drop(m,m.name+" left the room."));
 p.Data=(ch,buf)=>{
 if(ch==0&&buf.Length<16384){var msg=Wire.Read<Msg>(Encoding.UTF8.GetString(buf));UI(()=>{if(group.ContainsValue(m)&&msg!=null)Receive(m,msg);});}
 if(!m.up)return;
 if((ch==1||ch==2)&&micTalk&&m.talking&&(ch==1||watching==m||watching==null)){
 try{m.player.normalize=audio.normalize;m.player.volume=audio.volume;m.player.sound=audio.sound;m.player.deaf=audio.deaf;m.player.output=audio.output;m.player.playing=true;m.player.Play(ch==2,buf,buf.Length,false);}catch(Exception ex){Note("Audio output: "+ex.Message);}}
 if(ch==3&&micTalk&&m.talking){
 if(buf[0]==1&&buf.Length==9){m.videoHeader=buf;UI(()=>{if(watching==m)IncomingVideo(buf);Streams();});}
 else if(buf[0]==2){m.videoHeader=null;UI(Streams);}
 else if(watching==m)IncomingVideo(buf);
 }
 if(ch==4&&filePeer==p)ReceiveFile(buf);
 };
 Task.Delay(42000).ContinueWith(t=>UI(()=>{if(!m.up&&group.ContainsValue(m))Drop(m,"Could not connect. A TURN relay may be needed.");}));
 return m;
 }
 async void Handshake(Msg request,bool offer){
 Member member=null;
 try{
 member=NewPeer(request.id,request.info);if(!online)status.Text="Connecting…";
 var sd=await Task.Run(delegate{if(!offer)member.p.Remote("offer",request.text);return member.p.Local(offer?"offer":"answer");});
 if(link!=null&&group.ContainsValue(member))link.Post(new Msg{type=offer?"offer":"answer",text=sd,id=room.device,token=request.id,info=nonce,name=request.info});
 }catch(Exception e){if(member!=null)Drop(member,e.Message);else Note(e.Message);}
 }
 void Receive(Member sender,Msg m){
 var p=sender.p;
 switch(m.type){
 case "hello":
 case "voice":
 if(m.type=="hello"){sender.name=String.IsNullOrWhiteSpace(m.name)?"Guest":m.name.Substring(0,Math.Min(24,m.name.Length));room.friend=sender.name;
 if(!room.owner&&m.owner&&m.info!=null)room.title=m.info.Substring(0,Math.Min(m.info.Length,32));
 room.paired=true;if(!room.known.ContainsKey(sender.id)&&room.known.Count<12||room.known.ContainsKey(sender.id))room.known[sender.id]=sender.name;Persist();DrawChat();}
 bool justJoined=m.flag&&!sender.talking;sender.talking=m.flag;
 if(!m.flag){sender.player.Reset();sender.videoHeader=null;}
 RefreshPeers();Streams();var hd=currentHeader;if(justJoined&&hd!=null&&voice)p.Send(3,hd,hd.Length);break;
 case "ping":p.Send(new Msg{type="pong",at=m.at});break;
 case "pong":ping=(int)((Stopwatch.GetTimestamp()-m.at)*1000/Stopwatch.Frequency);break;
 case "chat":if(m.text!=null&&m.text.Length<=1000&&!String.IsNullOrEmpty(m.id)&&m.id.Length==22){
 if(!room.log.Exists(x=>x.id==m.id)){m.name=sender.name;m.targets=null;m.mine=m.pending=false;m.at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();Add(m);}
 p.Send(new Msg{type="ack",id=m.id});}break;
 case "ack":var match=room.log.Find(x=>x.id==m.id&&x.mine);if(match!=null&&match.pending){if(match.targets!=null)match.targets.Remove(sender.id);match.pending=match.targets!=null&&match.targets.Count>0;Persist();DrawChat();}break;
 case "offerFile":if(filePeer!=null){p.Send(new Msg{type="cancel"});break;}filePeer=p;OfferIn(m);break;
 case "accept":if(filePeer==p)Upload(m.id);break;
 case "fileOK":if(filePeer==p&&m.id!=null&&m.id==fileId){Attach(fileId,System.IO.Path.GetFileName(pendingPath),pendingBytes,true);AbortTransfer();ack.Text="Delivered";}break;
 case "cancel":if(filePeer==p){AbortTransfer();Note("Transfer cancelled.");}break;
 }
 }
 async void Manual(){
 if(online||room==null)return;CloseNetwork();
 bool owner=room.owner;
 using(var d=new Form{Text="Dicksword · manual pairing",Icon=Icon,StartPosition=FormStartPosition.CenterParent,BackColor=panel,ForeColor=Color.White,Font=Font,Size=new Size(550,395)}){
 var f=Flow();f.Dock=DockStyle.Fill;f.FlowDirection=FlowDirection.TopDown;f.WrapContents=false;
 var hint=Txt(owner?"Preparing your offer…":"Paste the creator's offer. Both PCs need the same room code.",485);
 var paste=Box("",470);paste.Multiline=true;paste.Height=75;paste.MaxLength=24000;
 var result=Box("",470);result.Multiline=true;result.Height=75;result.ReadOnly=true;
 var copy=Btn("Copy message",()=>{if(result.Text!="")Clipboard.SetText(result.Text);});
 var action=Btn(owner?"Connect":"Generate reply",()=>{},true);
 f.Controls.AddRange(new Control[]{hint,result,copy,paste,action});d.Controls.Add(f);
 try{
 var p=NewPeer("manual",Wire.Id()).p;var k=room.key;nonce=Wire.Id();
 if(owner){
 var desc=await Task.Run(()=>p.Local("offer"));result.Text=Wire.Seal(k,new Msg{type="offer",id=nonce,text=desc});hint.Text="Copy your offer privately and paste your friend's reply below.";
 }
 action.Click+=async(s,e)=>{
 try{
 var m=Wire.Open(k,paste.Text.Trim());if(m.type!=(owner?"answer":"offer")||owner&&m.token!=nonce)throw new Exception("Wrong message");
 p.Remote(m.type,m.text);
 if(!owner){var desc=await Task.Run(()=>p.Local("answer"));result.Text=Wire.Seal(k,new Msg{type="answer",text=desc,token=m.id});hint.Text="Send your reply privately. Keep this open until connected.";}
 else hint.Text="Connecting…";
 action.Enabled=false;
 }catch{hint.Text="Check the room code and paste the full encrypted message.";}
 };
 var t=new System.Windows.Forms.Timer{Interval=500};t.Tick+=(s,e)=>{if(online)d.Close();};t.Start();d.ShowDialog(this);t.Dispose();
 if(!online)CloseNetwork();
 }catch(Exception ex){CloseNetwork();Note(ex.Message);}
 }
 }
}

