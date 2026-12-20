"""建立測試用 NAS 結構（用 Drive 下載的真實京阪照片）。用法：python3 make_sandbox.py <照片來源資料夾> <沙盒資料夾>"""
import datetime as dt, os, shutil, subprocess, sys
from pathlib import Path
from PIL import Image
import pillow_heif
pillow_heif.register_heif_opener()

src, sb = Path(sys.argv[1]), Path(sys.argv[2])
shutil.rmtree(sb, ignore_errors=True)
photo = sb / "volume1/photo"; inbox = photo / "收件夾"
JST = dt.timezone(dt.timedelta(hours=9))
def put(name, rel, mtime=None):
    p = inbox / rel; p.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src / name, p)
    if mtime: os.utime(p, (mtime.timestamp(), mtime.timestamp()))
    return p

put("xt5_5547.jpg", "粗勇/IMG_5547.jpg")                      # X-T5，EXIF +08:00
put("xt5_5548.jpg", "IMG_5548.jpg")                           # X-T5，放收件夾最上層（來源用相機型號）
put("ip_5490.jpg", "粗勇/IMG_5490.jpg")                        # iPhone，EXIF +09:00
put("ip_5490.jpg", "佳樺/IMG_5490.jpg")                        # 同一張（AirDrop 給別人）→ 這次執行內重複
put("ip_5499.jpg", "雲端/Day7 12-11 大阪 勝尾寺・心齋橋・道頓堀/粗勇/12-11_112250_粗勇_IMG_5499.jpg")  # Cloud Sync 下來的 App 檔名
put("xt5_7140_noexif.jpg", "勇媽/IMG_7140.jpg", dt.datetime(2026,12,7,9,13,41,tzinfo=JST))   # X-T5 無 EXIF，檔案時間慢 1 小時
put("ip_4216_noexif.jpg", "IMG_4216.jpg", dt.datetime(2026,12,5,19,14,0,tzinfo=JST))       # iPhone 修過、無 EXIF
# 已經在旅程資料夾裡的同一張（之前整理過）→ 收件夾這張要被認成重複
d = photo / "2026京都大阪/Day7 12-11 大阪 勝尾寺・心齋橋・道頓堀"; d.mkdir(parents=True)
shutil.copy2(src / "xt5_5548.jpg", d / "12-11_111500_X-T5_IMG_5548.jpg")
put("xt5_5548.jpg", "珠媽/DSCF5548.JPG")
# HEIC（iPhone 原始格式），EXIF 2026-12-12 15:00:00 +09:00
im = Image.open(src / "ip_5490.jpg"); im.thumbnail((1200, 1200))
ex = Image.Exif(); ex[271] = "Apple"; ex[272] = "iPhone 16 Pro Max"; ex[274] = 6
ex.get_ifd(0x8769)[36867] = "2026:12:12 15:00:00"; ex.get_ifd(0x8769)[36881] = "+09:00"
(inbox / "粗勇").mkdir(exist_ok=True); im.save(inbox / "粗勇/IMG_6001.HEIC", exif=ex.tobytes())
# 不屬於任何旅程（11/1 在台灣拍的）
im2 = Image.new("RGB", (400, 300), "gray"); ex2 = Image.Exif(); ex2[271] = "Apple"; ex2[272] = "iPhone 16 Pro Max"
ex2.get_ifd(0x8769)[36867] = "2026:11:01 10:00:00"; ex2.get_ifd(0x8769)[36881] = "+08:00"
im2.save(inbox / "IMG_3001.jpg", exif=ex2.tobytes())
# 影片：iPhone MOV 帶 Apple creationdate（有時區）
if shutil.which("ffmpeg"):
    subprocess.run(["ffmpeg","-loglevel","error","-f","lavfi","-i","color=c=red:s=320x240:d=1","-c:v","libx264","-preset","veryfast",
        "-metadata","com.apple.quicktime.creationdate=2026-12-10T20:30:05+0900","-movflags","use_metadata_tags",
        str(inbox / "粗勇/IMG_6100.MOV")], check=True)
# 不支援的檔案、Synology 系統資料夾
(inbox / "粗勇/IMG_5490.AAE").write_text("x")
(inbox / "@eaDir/IMG_5547.jpg").mkdir(parents=True)
(sb / "app").mkdir()
print("沙盒建立完成：", sb)
