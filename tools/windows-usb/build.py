"""Build the optional one-shot Windows tool. Optionally test with two studio AVIs."""
import os
from pathlib import Path
import subprocess
import sys
import zipfile

here = Path(__file__).resolve().parent
root = here.parents[1]
out = root / ".build" / "usb"
out.mkdir(parents=True, exist_ok=True)
source = here / "MoakitUsb.cs"
exe = out / "MOAKIT-USB.exe"
compiler = [os.environ.get("MCS", "mcs"), "-warnaserror", "-optimize+", "-r:System.Windows.Forms", "-r:System.Drawing"]
subprocess.run([*compiler, "-target:winexe", f"-out:{exe}", source], check=True)
if len(sys.argv) > 1:
    test = out / "test.exe"
    subprocess.run([*compiler, "-main:TestSave", f"-out:{test}", source, here / "TestSave.cs"], check=True)
    subprocess.run([os.environ.get("MONO", "mono"), test, *sys.argv[1:]], check=True)

bundle = root / "web" / "badge" / "windows" / "MOAKIT-USB.zip"
bundle.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as z:
    z.write(exe, exe.name)
    z.write(source, source.name)
    z.writestr("사용법.txt", (here / "guide.txt").read_text(encoding="utf-8").replace("\n", "\r\n").encode("utf-8-sig"))
print(bundle.relative_to(root), bundle.stat().st_size)
