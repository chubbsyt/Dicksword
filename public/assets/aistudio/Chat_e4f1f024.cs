using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Threading;
partial class Desk{
 string pendingPath,fileId;byte[] pendingBytes;volatile Msg incoming;
 MemoryStream partial;object fileLock=new object();bool updating;
 Dictionary<string,byte[]> localFiles=new Dictionary<string,byte[]>();
 Dictionary<string,Image> pics=new Dictionary<string,Image>();
 void FileSend(Msg msg){var p=filePeer;if(p!=null)p.Send(msg);}
 void BuildChat(){
 var heading=Txt("    #   general",300);heading.Dock=DockStyle.Top;heading.Font=new Font("Segoe UI",15,FontStyle.Bold);heading.Height=54;heading.ForeColor=Color.White;
 feed.Dock=DockStyle.Fill;feed.FlowDirection=FlowDirection.TopDown;feed.WrapContents=false;feed.AutoScroll=true;
 composer.Dock=DockStyle.Bottom;composer.Height=99;composer.FlowDirection=FlowDirection.TopDown;composer.WrapContents=false;
 var top=Flow();top.Height=42;top.Padding=Padding.Empty;top.AutoScroll=false;
 var bottom=Flow();bottom.Height=44;bottom.Padding=Padding.Empty;bottom.AutoScroll=false;
 ack.Width=280;top.Controls.AddRange(new Control[]{Btn("+ File",()=>SelectFile(false)),Btn("Photo",()=>SelectFile(true)),Btn("GIF",Gifs),ack,Btn("Cancel",()=>{FileSend(new Msg{type="cancel"});AbortTransfer();})});
 bottom.Controls.AddRange(new Control[]{draft,Btn("Send",SendChat,true)});
 composer.Controls.AddRange(new Control[]{top,bottom});chat.Controls.AddRange(new Control[]{feed,composer,heading});
 Action fit=()=>{composer.Height=116;top.Width=bottom.Width=Math.Max(290,chat.ClientSize.Width-45);draft.Width=Math.Max(130,bottom.Width-135);ack.Width=Math.Max(62,top.Width-390);ResizeChat();};
 chat.Resize+=(s,e)=>fit();chat.VisibleChanged+=(s,e)=>fit();fit();
 draft.KeyDown+=(s,e)=>{if(e.KeyCode==Keys.Enter){e.SuppressKeyPress=true;SendChat();}else if(e.Control&&e.KeyCode==Keys.V&&Clipboard.ContainsImage()){e.SuppressKeyPress=true;using(var im=Clipboard.GetImage())using(var ms=new MemoryStream()){im.Save(ms,System.Drawing.Imaging.ImageFormat.Png);Stage("Paste.png",ms.ToArray());}}};
 feed.AllowDrop=true;feed.DragEnter+=(s,e)=>e.Effect=e.Data.GetDataPresent(DataFormats.FileDrop)?DragDropEffects.Copy:DragDropEffects.None;
 feed.DragDrop+=(s,e)=>{string[] files=e.Data.GetData(DataFormats.FileDrop) as string[];if(files!=null&&files.Length>0)Stage(files[0],null);};
 }
 void ResizeChat(){
 if(updating)return;int width=Math.Max(250,feed.ClientSize.Width-52);
 foreach(Control c in feed.Controls)if(c is Label&&c.AutoSize)c.MaximumSize=new Size(width,0);
 }
 static string SafeName(string n){if(String.IsNullOrWhiteSpace(n))return "Attachment";foreach(char c in Path.GetInvalidFileNameChars())n=n.Replace(c,'_');return n.Substring(0,Math.Min(n.Length,160));}
 void Add(Msg m){
 room.log.Add(m);while(room.log.Count>200){int i=room.log.FindIndex(x=>!x.pending);if(i<0)break;room.log.RemoveAt(i);}
 Persist();if(!chat.Visible&&!m.mine){unread++;chatTab.Text="#    general    ("+unread+")";}DrawChat();
 }
 void DrawChat(){
 if(!chat.Visible||room==null)return;
 updating=true;feed.SuspendLayout();
 while(feed.Controls.Count>0){var c=feed.Controls[0];feed.Controls.RemoveAt(0);c.Dispose();}
 if(room.log.Count==0)feed.Controls.Add(Txt("Write a message or join Lounge. Text queues while your friend is offline.",560));
 foreach(var item in room.log){
 var m=item;
 DateTime time=DateTime.Now;try{time=DateTimeOffset.FromUnixTimeMilliseconds(m.at).LocalDateTime;}catch{}
 var head=Txt((m.mine?room.name:m.name??room.friend)+"     "+time.ToString("dd MMM  HH:mm")+(m.mine?(m.pending?"    ·  queued":"    ·  delivered"):""),450);
 head.ForeColor=m.mine?mint:Color.LightSkyBlue;head.Margin=new Padding(12,10,0,0);feed.Controls.Add(head);
 var text=Txt(m.text??"",440);text.AutoSize=true;text.UseMnemonic=false;text.Margin=new Padding(12,1,2,6);text.ForeColor=Color.White;feed.Controls.Add(text);
 Image picture=null;
 if(m.gif!=null&&Array.IndexOf(new[]{"GG","LOL","WOW","BRB","NICE","YES","NOPE","GLHF"},m.gif)>=0){
 string path=Path.Combine(root,"GIF",m.gif+".gif");if(!pics.TryGetValue(m.gif,out picture)&&File.Exists(path))pics[m.gif]=picture=Image.FromFile(path);
 }else if(m.id!=null)pics.TryGetValue(m.id,out picture);
 if(picture!=null){var pb=new PictureBox{Image=picture,Width=300,Height=150,SizeMode=PictureBoxSizeMode.Zoom,Margin=new Padding(12,3,3,7)};feed.Controls.Add(pb);}
 if(m.type=="file"&&m.id!=null&&localFiles.ContainsKey(m.id)){
 feed.Controls.Add(Btn("Save "+SafeName(m.text),()=>{using(var dlg=new SaveFileDialog{FileName=SafeName(m.text),OverwritePrompt=true})if(dlg.ShowDialog(this)==DialogResult.OK)File.WriteAllBytes(dlg.FileName,localFiles[m.id]);}));
 }else if(m.type=="file")feed.Controls.Add(Txt("File expired",220));
 }
 updating=false;ResizeChat();feed.ResumeLayout();if(feed.Controls.Count>0)feed.ScrollControlIntoView(feed.Controls[feed.Controls.Count-1]);
 }
 void Gifs(){
 using(var popup=new Form{Text="Choose a GIF",Icon=Icon,BackColor=dark,ClientSize=new Size(618,304),StartPosition=FormStartPosition.CenterParent}){
 var f=Flow();f.Dock=DockStyle.Fill;popup.Controls.Add(f);
 foreach(string path in Directory.GetFiles(Path.Combine(root,"GIF"),"*.gif")){
 string id=Path.GetFileNameWithoutExtension(path);var p=new PictureBox{Width=139,Height=94,Image=Image.FromFile(path),SizeMode=PictureBoxSizeMode.Zoom,Cursor=Cursors.Hand};p.Click+=(s,e)=>{TextOut("GIF · "+id,id);popup.Close();};f.Controls.Add(p);
 }
 f.Controls.Add(Btn("Choose another GIF",()=>{popup.Close();SelectFile(true);}));popup.ShowDialog(this);foreach(Control c in f.Controls)if(c is PictureBox)((PictureBox)c).Image.Dispose();
 }
 }
 void TextOut(string text,string gif){
 if(room.log.FindAll(x=>x.pending).Count>=80){Note("Queued message limit reached.");return;}
 var m=new Msg{type="chat",targets=room.known.Count==0?null:new List<string>(room.known.Keys),text=text,gif=gif,mine=true,pending=true,id=Wire.Id(),at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()};Add(m);Send(m);
 }
 void SendChat(){
 if(draft.Text.Trim()!=""){TextOut(draft.Text.Trim(),null);draft.Clear();}
 if(pendingPath==null||fileId!=null)return;
 if(!online){Note("Both people must be connected to send files.");return;}
 if(activeMembers.Length==1)filePeer=activeMembers[0].p;
 else{
 using(var prompt=new Form{Text="Send to",Icon=Icon,StartPosition=FormStartPosition.CenterParent,Size=new Size(310,280),BackColor=dark,Font=Font}){
 var box=Flow();box.Dock=DockStyle.Fill;box.FlowDirection=FlowDirection.TopDown;prompt.Controls.Add(box);
 foreach(var member in activeMembers){var recipient=member;box.Controls.Add(Btn(member.name,()=>{filePeer=recipient.p;prompt.Close();}));}
 prompt.ShowDialog(this);if(filePeer==null)return;
 }}
 fileId=Wire.Id();ack.Text="Waiting for acceptance";FileSend(new Msg{type="offerFile",id=fileId,name=SafeName(Path.GetFileName(pendingPath)),size=pendingBytes.Length});
 }
 void SelectFile(bool pic){using(var d=new OpenFileDialog{Filter=pic?"Pictures|*.png;*.jpg;*.jpeg;*.gif;*.bmp":"Files|*.*"})if(d.ShowDialog(this)==DialogResult.OK)Stage(d.FileName,null);}
 void Stage(string name,byte[] data){
 if(fileId!=null||incoming!=null){Note("Finish the current transfer first.");return;}
 try{long size=data==null?new FileInfo(name).Length:data.Length;
 if(size<1||size>52428800){Note("Choose a file up to 50 MiB.");return;}
 pendingBytes=data??File.ReadAllBytes(name);pendingPath=name;ack.Text=Path.GetFileName(name)+"  ·  "+(size/1024)+" KB";}catch(Exception e){Note(e.Message);}
 }
 void AbortTransfer(){
 lock(fileLock){partial=null;incoming=null;filePeer=null;}pendingBytes=null;pendingPath=fileId=null;ack.Text="";
 }
 void OfferIn(Msg m){
 if(incoming!=null||pendingPath!=null||m.size<1||m.size>52428800||m.id==null||m.id.Length!=22||MessageBox.Show("Receive "+SafeName(m.name)+" ("+(m.size/1024)+" KB)? Save it before closing the app.","File from your friend",MessageBoxButtons.YesNo)!=DialogResult.Yes){FileSend(new Msg{type="cancel"});filePeer=null;return;}
 lock(fileLock){partial=new MemoryStream((int)m.size);incoming=m;}ack.Text="Receiving…";FileSend(new Msg{type="accept",id=m.id});
 }
 void Attach(string id,string filename,byte[] bytes,bool mine){
 if(room==null)return;
 int sum=0;foreach(var buf in localFiles.Values)sum+=buf.Length;
 if(sum+bytes.Length>104857600||localFiles.Count>=30){Note("Previous attachment cache cleared.");localFiles.Clear();}
 localFiles[id]=bytes;
 if(bytes.Length<=12582912&&System.Text.RegularExpressions.Regex.IsMatch(filename,@"\.(png|gif|jpe?g|bmp)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase)){
 try{var image=Image.FromStream(new MemoryStream(bytes),false,true);if((long)image.Width*image.Height<=24000000)pics[id]=image;else image.Dispose();}catch{}
 }
 Add(new Msg{type="file",id=id,text=SafeName(filename),mine=mine,at=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()});
 }
 void ReceiveFile(byte[] b){
 lock(fileLock){
 var m=incoming;if(m==null||b.Length<23||Encoding.ASCII.GetString(b,0,22)!=m.id||partial.Length+b.Length-22>m.size)return;
 partial.Write(b,22,b.Length-22);
 if(partial.Length==m.size){var buf=partial.GetBuffer();partial=null;incoming=null;UI(()=>{ack.Text="Received · save now";Attach(m.id,m.name,buf,false);FileSend(new Msg{type="fileOK",id=m.id});filePeer=null;});}
 }
 }
 async void Upload(string id){
 if(id==null||fileId!=id||pendingBytes==null)return;
 var p=filePeer;var bytes=pendingBytes;byte[] b=new byte[16406];Encoding.ASCII.GetBytes(id).CopyTo(b,0);
 for(int i=0;i<bytes.Length;){
 if(filePeer!=p||fileId!=id)return;
 if(p.Pending(4)>65536){await Task.Delay(15);continue;}
 int n=Math.Min(16384,bytes.Length-i);Buffer.BlockCopy(bytes,i,b,22,n);if(!p.Send(4,b,n+22)){AbortTransfer();return;}
 i+=n;ack.Text="Sending  "+(100L*i/bytes.Length)+"%";if(encoder!=null||receiver!=null)await Task.Delay(70);else if(i%131072==0)await Task.Delay(1);
 }
 }
}
