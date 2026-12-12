// Build with the .NET Framework C# compiler, or Mono mcs (see build.py).
// Local, one-shot copy. No administrator rights, network, service or autorun.
using System;
using System.IO;
using System.Drawing;
using System.Text;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using System.Windows.Forms;

static class StudioFile {
    const int MaxSize = 8 * 1024 * 1024;
    public static bool Recognized(byte[] data) {
        if (data.Length < 5754 || data.Length > MaxSize) return false;
        long end=5742L+BitConverter.ToUInt32(data,5738);
        if (end<5754 || end+8>data.Length || Encoding.ASCII.GetString(data,(int)end,4)!="idx1" ||
            end+8+BitConverter.ToUInt32(data,(int)end+4)!=data.Length) return false;
        string head = Encoding.ASCII.GetString(data,0,5746);
        return head.StartsWith("RIFF",StringComparison.Ordinal) &&
            BitConverter.ToUInt32(data,4)+8L == data.Length &&
            head.Substring(8,8)=="AVI LIST" && head.Substring(20,8)=="hdrlavih" &&
            head.Substring(108,8)=="vidsMJPG" && head.Contains("AviBuilder\0") &&
            head.Substring(5742,4)=="movi" && BitConverter.ToUInt32(data,48)>0 &&
            BitConverter.ToUInt32(data,64)==368 && BitConverter.ToUInt32(data,68)==368;
    }
    public static byte[] Load(string path) {
        using (var stream = File.OpenRead(path)) {
            if (stream.Length > MaxSize) throw new InvalidDataException("8 MB 이하의 스튜디오 영상을 골라 주세요.");
            using (var reader = new BinaryReader(stream)) return reader.ReadBytes((int)stream.Length);
        }
    }
    public static bool Same(byte[] a,byte[] b) {
        if (a.Length!=b.Length) return false;
        for(int i=0;i<a.Length;i++) if (a[i]!=b[i]) return false;
        return true;
    }
    static bool Link(string path) {
        return (File.GetAttributes(path) & FileAttributes.ReparsePoint)!=0;
    }

    // Write a spare file first. Never retire an earlier file without verifying
    // both the newly committed bytes and the old file's studio signature.
    public static string Save(string bag, byte[] data, bool clean, Action checkVolume) {
        if (!Recognized(data)) throw new InvalidDataException("키링 스튜디오의 368px AVI 영상을 골라 주세요.");
        checkVolume();
        if (!Directory.Exists(bag) || Link(bag) ||
            !String.Equals(Path.GetFileName(bag),"BAG",StringComparison.OrdinalIgnoreCase))
            throw new IOException("배지의 BAG 폴더를 확인해 주세요.");
        string path=null;
        for (int i=1;i<=99;i++) {
            var p=Path.Combine(bag, "MOAKIT"+(i==1?"":i.ToString())+".AVI");
            if (!File.Exists(p) && !Directory.Exists(p)) { path=p;break; }
        }
        if (path==null) throw new IOException("남은 저장 이름이 없어요. BAG 폴더를 확인하세요.");
        string tmp=Path.Combine(bag,Guid.NewGuid().ToString("N").Substring(0,8)+".TMP");
        bool created=false;
        try {
            checkVolume();
            using (var f=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                created=true;
                f.Write(data,0,data.Length);
                f.Flush(true);
            }
            checkVolume();
            if (Link(tmp)||!Same(Load(tmp),data)) throw new IOException("복사한 내용이 원본과 달라요.");
            File.Move(tmp,path); // do not replace a competing or unrelated file
            created=false;
            checkVolume();
            if (Link(path)||!Same(Load(path),data)) throw new IOException("저장한 내용을 확인하지 못했어요.");
        } finally {
            if (created) try { checkVolume(); if (File.Exists(tmp)&&!Link(tmp)) File.Delete(tmp); } catch {}
        }
        int removed=0;
        if (clean) try {
            checkVolume();
            foreach (string previous in Directory.GetFiles(bag,"*.AVI")) {
                if (String.Equals(previous,path,StringComparison.OrdinalIgnoreCase) ||
                    !Regex.IsMatch(Path.GetFileName(previous),@"^(MOAKIT(?:[2-9]|[1-9][0-9])?|M[0-9A-F]{7})\.AVI$",RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
                    continue;
                checkVolume();
                if (Link(previous)||new FileInfo(previous).Length>MaxSize||!Recognized(Load(previous))) continue;
                checkVolume();
                if (!File.Exists(path)||Link(path)||!Same(Load(path),data)) throw new IOException();
                File.Delete(previous);
                removed++;
            }
        } catch {
            return Path.GetFileName(path)+" 저장 확인 완료. 이전 작품이 남아 있을 수 있어요.";
        }
        return Path.GetFileName(path)+" 저장 확인 완료"+(removed==0?"":" · 이전 작품 "+removed+"개 정리")+"\nWindows에서 안전하게 꺼낸 뒤 확인하세요.";
    }
}

sealed class UsbWindow : Form {
    const string Root=@"D:\";
    const string Bag=@"D:\BAG";
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool GetVolumeInformation(string root, IntPtr volumeName, int size, out uint serial,
        out uint maxComponent, out uint flags, IntPtr fileSystemName, int capacity);
    static uint Volume() {
        uint id,length,flags;
        var d=new DriveInfo(Root);
        if (d.DriveType!=DriveType.Removable || !d.IsReady ||
            !GetVolumeInformation(Root,IntPtr.Zero,0,out id,out length,out flags,IntPtr.Zero,0))
            throw new IOException("D 드라이브 연결을 확인하세요.");
        return id;
    }
    readonly Label file=new Label(),status=new Label();
    readonly Button choose=new Button(),start=new Button();
    readonly CheckBox clean=new CheckBox();
    readonly Timer timer=new Timer();
    readonly Color ink=Color.FromArgb(25,38,64),blue=Color.FromArgb(56,90,212);
    byte[] movie;
    DateTime end;
    public UsbWindow() {
        Text="MOAKIT · 키링 USB 도우미";
        BackColor=Color.White; ForeColor=ink;
        Font=new Font("Malgun Gothic",10F);
        AutoScaleMode=AutoScaleMode.Font;
        StartPosition=FormStartPosition.CenterScreen;
        FormBorderStyle=FormBorderStyle.FixedSingle; MaximizeBox=false;
        ClientSize=new Size(524,366);
        var title=new Label{Text="키링 USB 대기 저장",Font=new Font(Font.FontFamily,17F,FontStyle.Bold)};
        Add(title,26,18,470,40);
        var hint=new Label{Text="다른 USB를 뺀 뒤 키링 영상 파일을 선택하세요.\n연결 대기 중 이동식 드라이브 D:의 BAG 폴더에 한 번 저장합니다."};
        Add(hint,28,66,472,48);
        choose.Text="영상 선택";choose.Click+=Pick;
        Add(choose,28,126,116,40);
        file.Text="MOAKIT.AVI";file.AutoEllipsis=true;file.TextAlign=ContentAlignment.MiddleLeft;
        Add(file,157,126,340,40);
        clean.Text="새 파일을 확인한 뒤 이전 키링 스튜디오 영상 정리";
        clean.Checked=true;Add(clean,28,178,470,30);
        start.Enabled=false;start.Text="연결 대기";start.Click+=Toggle;
        start.FlatStyle=FlatStyle.Flat;start.FlatAppearance.BorderSize=0;
        start.BackColor=blue;start.ForeColor=Color.White;start.Font=new Font(Font,FontStyle.Bold);
        Add(start,28,219,468,49);
        status.Text="파일을 선택하면 연결 대기를 시작할 수 있어요.";
        status.ForeColor=blue;Add(status,28,283,468,75);
        timer.Interval=200;timer.Tick+=Probe;
        FormClosed+=(s,e)=>timer.Dispose();
    }
    void Add(Control c,int x,int y,int w,int h) {
        c.SetBounds(x,y,w,h);Controls.Add(c);
    }
    void Pick(object sender,EventArgs args) {
        using (var dialog=new OpenFileDialog { Filter="키링 영상 (*.avi)|*.avi",CheckFileExists=true,
            RestoreDirectory=true,Title="내려받은 키링 영상 선택" }) {
            if(dialog.ShowDialog()!=DialogResult.OK) return;
            movie=null;start.Enabled=false;file.Text="";
            try {
                var bytes=StudioFile.Load(dialog.FileName);
                if(!StudioFile.Recognized(bytes))throw new InvalidDataException("스튜디오에서 내려받은 368px AVI 파일을 골라 주세요.");
                movie=bytes;file.Text=Path.GetFileName(dialog.FileName)+" · "+((bytes.Length+1023)/1024)+" KB";
                start.Enabled=true;status.Text="연결 대기를 누른 다음 키링을 꽂으세요.";
            } catch(Exception e) {status.Text=e.Message;}
        }
    }
    void Finish(string message) {
        timer.Stop();start.Text="연결 대기";choose.Enabled=true;clean.Enabled=true;start.Enabled=movie!=null;
        status.Text=message;
    }
    void Toggle(object sender,EventArgs args) {
        if(timer.Enabled){Finish("연결 대기를 취소했어요.");return;}
        if(movie==null)return;
        if(Directory.Exists(Bag) && MessageBox.Show(this,
            "이미 D 드라이브에 BAG 폴더가 있어요. 연결한 배지가 맞나요?",
            "저장 위치 확인",MessageBoxButtons.YesNo,MessageBoxIcon.Question,
            MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
        choose.Enabled=false;clean.Enabled=false;start.Text="대기 취소";
        end=DateTime.UtcNow.AddSeconds(90);timer.Start();
        Probe(null,EventArgs.Empty);
    }
    void Probe(object sender,EventArgs args) {
        int left=(int)Math.Ceiling((end-DateTime.UtcNow).TotalSeconds);
        if(left<=0){Finish("D 드라이브의 BAG 폴더를 찾지 못했어요. 데이터를 전송할 수 있는 케이블로 연결해 보세요.");return;}
        status.Text="지금 배지를 연결하세요. D 드라이브 대기 중 · "+left+"초";
        uint id;
        try {id=Volume();if(!Directory.Exists(Bag))return;} catch(IOException){return;}catch(UnauthorizedAccessException){return;}
        timer.Stop();start.Enabled=false;status.Text="저장한 내용을 확인할 때까지 연결을 유지하세요.";Refresh();
        try {
            Finish(StudioFile.Save(Bag,movie,clean.Checked,delegate {
                if(Volume()!=id)throw new IOException("연결한 드라이브가 바뀌었어요.");
            }));
        } catch(Exception e) {
            Finish("저장을 확인하지 못했어요. BAG 폴더를 확인한 후 다시 시도하세요.\n"+e.Message);
        }
    }
    [STAThread] public static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new UsbWindow());
    }
}
