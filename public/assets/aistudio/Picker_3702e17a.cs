using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Collections;
class Picker:Control {
 public readonly ArrayList Items=new ArrayList();
 public event EventHandler SelectedIndexChanged;
 int index=-1;bool over;
 public int SelectedIndex{get{return index;}set{if(value>=Items.Count||value<0)return;index=value;Text=Items[index].ToString();Invalidate();if(SelectedIndexChanged!=null)SelectedIndexChanged(this,EventArgs.Empty);}}
 public object SelectedItem{get{return index>=0&&index<Items.Count?Items[index]:null;}}
 static Color tile=Color.FromArgb(29,34,44),mint=Color.FromArgb(124,234,199);
 public Picker(){Width=175;Height=33;Cursor=Cursors.Hand;DoubleBuffered=true;TabStop=true;Margin=new Padding(4,3,5,3);SetStyle(ControlStyles.Selectable,true);}
 protected override void OnMouseEnter(EventArgs e){over=true;Invalidate();}
 protected override void OnMouseLeave(EventArgs e){over=false;Invalidate();}
 protected override void OnGotFocus(EventArgs e){Invalidate();}
 protected override void OnLostFocus(EventArgs e){Invalidate();}
 protected override void OnPaint(PaintEventArgs e){
 var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;g.Clear(Parent.BackColor);
 using(var path=new GraphicsPath()){
 int d=13;path.AddArc(1,1,d,d,180,90);path.AddArc(Width-d-2,1,d,d,270,90);path.AddArc(Width-d-2,Height-d-2,d,d,0,90);path.AddArc(1,Height-d-2,d,d,90,90);path.CloseFigure();
 using(var b=new SolidBrush(over?Color.FromArgb(39,47,59):tile))g.FillPath(b,path);
 using(var p=new Pen(Focused?mint:Color.FromArgb(56,64,80)))g.DrawPath(p,path);
 }
 TextRenderer.DrawText(g,Text,Font,new Rectangle(11,1,Width-39,Height-2),Enabled?Color.FromArgb(234,238,249):Color.Gray,TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis|TextFormatFlags.SingleLine|TextFormatFlags.NoPrefix);
 using(var p=new Pen(Enabled?mint:Color.Gray,1.7f))g.DrawLines(p,new Point[]{new Point(Width-22,14),new Point(Width-17,19),new Point(Width-12,14)});
 }
 protected override void OnMouseDown(MouseEventArgs e){Focus();Open();}
 protected override void OnKeyDown(KeyEventArgs e){if(e.KeyCode==Keys.Enter||e.KeyCode==Keys.Space||e.KeyCode==Keys.F4){e.Handled=true;Open();}else if(e.KeyCode==Keys.Down)SelectedIndex++;else if(e.KeyCode==Keys.Up)SelectedIndex--;else base.OnKeyDown(e);}
 class Palette:ProfessionalColorTable{
 public override Color ToolStripDropDownBackground{get{return tile;}}
 public override Color MenuItemSelected{get{return Color.FromArgb(42,64,70);}}
 public override Color MenuItemBorder{get{return Color.FromArgb(61,96,92);}}
 public override Color MenuBorder{get{return Color.FromArgb(60,71,82);}}
 }
 void Open(){
 if(Items.Count==0)return;
 var popup=new ContextMenuStrip{Font=Font,ShowImageMargin=false,ShowCheckMargin=false,BackColor=tile,ForeColor=Color.White,Renderer=new ToolStripProfessionalRenderer(new Palette()),Padding=new Padding(4)};
 int width=Width;
 foreach(var obj in Items)width=Math.Min(500,Math.Max(width,TextRenderer.MeasureText(obj.ToString(),Font).Width+55));
 for(int i=0;i<Items.Count;i++){
 int option=i;var item=new ToolStripMenuItem((i==index?"✓   ":"     ")+Items[i].ToString().Replace("&","&&")){ForeColor=i==index?mint:Color.White,AutoSize=false,Width=width,Height=31};
 item.Click+=(s,e)=>SelectedIndex=option;popup.Items.Add(item);
 }
 popup.Closed+=(s,e)=>BeginInvoke((Action)(()=>popup.Dispose()));popup.Show(this,new Point(0,Height+2));
 }
}
