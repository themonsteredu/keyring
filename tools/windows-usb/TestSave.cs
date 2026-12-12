// Pass two different studio AVIs, including programs with speech.
using System;
using System.IO;

static class TestSave {
    static void Check(bool ok) { if(!ok) throw new Exception("USB storage check failed"); }
    static void Main(string[] args) {
        byte[] weather=StudioFile.Load(args[0]),preset=StudioFile.Load(args[1]);
        Check(StudioFile.Recognized(weather) && StudioFile.Recognized(preset) && !StudioFile.Same(weather,preset));
        var broken=(byte[])weather.Clone();
        // The idx1 chunk moves with the number of video and audio packets.
        int index = 5742 + (int)BitConverter.ToUInt32(broken,5738);
        broken[index]^=1;
        Check(!StudioFile.Recognized(broken));
        string root=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),Guid.NewGuid().ToString("N"))).FullName;
        try {
            string bag=Directory.CreateDirectory(Path.Combine(root,"BAG")).FullName;
            Action ok=delegate {};
            try {StudioFile.Save(root,weather,true,ok);throw new Exception("Wrong folder");} catch (IOException) {}
            try {StudioFile.Save(bag,broken,true,ok);throw new Exception("Invalid data");} catch (InvalidDataException) {}
            string mine=Path.Combine(bag,"MOAKIT.AVI"),old=Path.Combine(bag,"M0BAD123.AVI");
            File.WriteAllText(mine,"mine");
            File.WriteAllBytes(old,preset);
            int calls=0;
            try {
                StudioFile.Save(bag,weather,true,delegate { if (++calls==3) throw new IOException("Disconnected"); });
                throw new Exception("Expected disconnect");
            } catch (IOException) {}
            Check(Directory.GetFiles(bag).Length==2 && StudioFile.Same(preset,File.ReadAllBytes(old)));
            calls=0;
            try {
                StudioFile.Save(bag,weather,true,delegate { if (++calls==4) throw new IOException("Lost before verification"); });
                throw new Exception("Expected disconnect");
            } catch (IOException) {}
            Check(Directory.GetFiles(bag).Length==3 && File.Exists(old));
            StudioFile.Save(bag,preset,false,ok);
            Check(Directory.GetFiles(bag).Length==4 && File.Exists(old));
            Console.WriteLine(StudioFile.Save(bag,weather,true,ok));
            Check(File.ReadAllText(mine)=="mine" && Directory.GetFiles(bag).Length==2 && !File.Exists(old));
            Check(StudioFile.Same(File.ReadAllBytes(Path.Combine(bag,"MOAKIT4.AVI")),weather));
            Console.WriteLine("PASS: two studio videos, corrupt input, wrong folder, two disconnects, opt out, cleanup, personal file");
        } finally { Directory.Delete(root,true); }
    }
}
