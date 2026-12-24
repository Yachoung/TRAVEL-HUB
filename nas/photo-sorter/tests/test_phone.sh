#!/bin/bash
# 手機備份匯入＋影片展示版：整晚流程走兩次（假的 docker，直接用本機 python 跑同一支程式）
# 用法：PATH=有 Pillow、numpy、opencv、imageio-ffmpeg 的 python:$PATH bash tests/test_phone.sh
set -e
SRC=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export SORTER_VOL=$T/vol SORTER_UPDATED=1 T SELF=$SRC/tests/test_phone.sh
A=$T/vol/docker/photo-sorter; ME=$T/vol/homes/alice/Photos; PH=$T/vol/photo
mkdir -p "$T/bin" "$A/scan" "$A/logs" "$A/state" "$ME/iPhone/2024/06" "$PH/收件夾"
cp "$SRC"/{*.py,*.gz,run.sh,retouch_standard.json} "$A/"
sed -i "s#^export PATH=.*#export PATH=$T/bin:\$PATH#" "$A/run.sh"
cat > "$T/bin/docker" <<'D'
#!/bin/bash
[ "$1" = ps ] && { echo "$BUSY"; exit 0; }
[ "$1" = image ] && exit 0
A=$SORTER_VOL/docker/photo-sorter
echo "$*" >> "$T/calls"
case "$*" in
  *--family*) [[ "$*" == *"/homes/wife/Photos:/me:ro"* && "$*" == *"/photo:/photo:ro"* && "$*" == *"--network none"* ]] || exit 9
     exec python3 "$A/phone_import.py" --me "$SORTER_VOL/homes/wife/Photos" --photo "$SORTER_VOL/photo" --out "$A/scan/family/wife" --family wife --home Taoyuan --min-age 0 ;;
  *phone_import.py*) [[ "$*" == *"/Photos:/me:ro"* && "$*" == *"/photo:/photo:ro"* && "$*" == *"--network none"* ]] || exit 9
     exec python3 "$A/phone_import.py" --me "$SORTER_VOL/homes/alice/Photos" --photo "$SORTER_VOL/photo" --out "$A/scan" --home "${@: -1}" --min-age 0 ;;
  *people.py*) exit 0 ;;
  *display_video.py*) exec python3 "$A/display_video.py" --config "$A/config.json" ;;
  *) exec python3 "$A/photo_sorter.py" --config "$A/config.json" --no-cull --no-enhance --execute ;;
esac
D
chmod +x "$T/bin/docker"
cat > "$A/config.json" <<E2
{"inbox":"$PH/收件夾","output_root":"$PH","trips_file":"trips.json","log_dir":"$A/logs","state_dir":"$A/state","display_root":"$A/display_work"}
E2
cat > "$A/trips.json" <<'E2'
{"cameras":[{"match":{"make":"FUJIFILM","model":"X-T5"},"label":"X-T5","clock_tz":"Asia/Taipei"},{"match":{"make":"Apple"},"label":"iPhone"}],
 "trips":[{"id":"t","name":"東京","folder":"2024東京","start":"2024-06-19","end":"2024-06-23","timezone":"Asia/Tokyo","phone":true,"exclude":["IMG_0009"],
 "days":[{"date":"2024-06-20","folder":"Day2 06-20 深大寺・吉祥寺"}]},
 {"id":"h","name":"待確認","folder":"待確認","start":"2023-01-01","end":"2023-01-05","timezone":"Asia/Tokyo","phone":true,"hold":true}]}
E2
python3 - <<'P'
import os, subprocess, sys
from pathlib import Path
from PIL import Image
import numpy as np
T = Path(os.environ["T"]); me = T / "vol/homes/alice/Photos/iPhone/2024/06"; lib = T / "vol/photo/2024東京/Day2 06-20 深大寺・吉祥寺"; lib.mkdir(parents=True)
TOKYO, HOME = (35.71, 139.80), (24.99, 121.30)
def pic(f, t, pos=TOKYO, seed=0, make="Apple", model="iPhone", off="+09:00", q=90, size=(320, 240)):
    r = np.random.RandomState(seed); im = Image.fromarray(r.randint(0, 255, (12, 16, 3), "uint8")).resize(size, Image.BICUBIC)
    ex = Image.Exif(); ex[271], ex[272] = make, model; s = ex.get_ifd(0x8769); s[36867] = t
    if off: s[36881] = off
    if pos:
        g = ex.get_ifd(0x8825); d = lambda v: (float(int(v)), float(int(v * 60) % 60), v * 3600 % 60); g[1], g[2], g[3], g[4] = "N", d(pos[0]), "E", d(pos[1])
    im.save(f, quality=q, exif=ex.tobytes())
pic(me / "IMG_0001.jpg", "2024:06:20 10:00:00", seed=1)                                  # 新的
pic(me / "IMG_0002.jpg", "2024:06:20 11:00:00", seed=2)                                  # 旅程資料夾已有：同名同時間
pic(lib / "6-20_110000_iPhone_IMG_0002.jpg", "2024:06:20 11:00:00", seed=2, q=60)
pic(me / "IMG_0003.jpg", "2024:06:20 12:00:00", seed=3)                                  # 已有：App 檔名差 1 小時、畫面一樣
pic(lib / "6-20_110000_粗勇_IMG_0003.jpg", "2024:06:20 12:00:00", seed=3, q=50, size=(160, 120))
pic(me / "IMG_0004.jpg", "2024:06:20 13:00:00", seed=4)                                  # 同名但不同照片：要收
pic(lib / "6-20_090000_粗勇_IMG_0004.jpg", "2024:06:20 09:00:00", seed=44)
pic(me / "IMG_0005.jpg", "2024:06:19 05:00:00", pos=HOME, seed=5, off="+08:00")          # 在家拍的
pic(me / "IMG_0006.jpg", "2024:06:25 05:00:00", seed=6)                                  # 日期外
pic(me / "IMG_0009.jpg", "2024:06:20 14:00:00", seed=9)                                  # 說不要的
pic(me / "DSCF0007.jpg", "2024:06:20 13:30:00", pos=None, seed=7, make="FUJIFILM", model="X-T5", off="")   # 單眼台灣時間 → 14:30
import imageio_ffmpeg; ff = imageio_ffmpeg.get_ffmpeg_exe()
def vid(name, *a): subprocess.run([ff, "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=3840x2160:r=60:d=2", "-f", "lavfi", "-i", "sine=d=2", *a, "-metadata", "make=Apple",
    "-metadata", "location=+35.7100+139.8000/", "-metadata", "creation_time=2024-06-20T03:00:00Z", str(me / name)], check=True)
hdr = ["-pix_fmt", "yuv420p10le", "-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc",
       "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", "-tag:v", "hvc1"]
vid("IMG_0100.MOV", *hdr); vid("IMG_0101.MOV", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-vf", "transpose=1,scale=-2:1280")
P
python3 - <<'P'
import os,re
from pathlib import Path
t=open(os.environ['SELF'],encoding='utf-8').read();i=t.index('import os, subprocess, sys\n');j=t.index('pic(me / "IMG_0001.jpg"')
Path(os.environ['T'],'pic.py').write_text(t[i:j].replace('; lib.mkdir(parents=True)',''),encoding='utf-8')
P
export SORTER_FFMPEG=$(python3 -c "import imageio_ffmpeg as i; print(i.get_ffmpeg_exe())")
sum0=$(cd "$ME" && find . -type f -exec md5sum {} + | sort | md5sum)
bash "$A/run.sh" --execute > "$T/o1" 2>&1; grep -q "還沒執行過" "$A/logs/手機匯入.txt"          # 沒有帳號檔：跳過、照常整理
printf 'alice\nTaoyuan\n' > "$A/scan/account.txt"
bash "$A/run.sh" --execute > "$T/o2" 2>&1 || { cat "$T/o2"; exit 1; }
cat "$A/scan/匯入報告.txt" "$A/logs/影片_最新.txt"
D="$PH/2024東京/Day2 06-20 深大寺・吉祥寺"
want="6-20_090000_粗勇_IMG_0004.jpg 6-20_100000_iPhone_IMG_0001.jpg 6-20_110000_iPhone_IMG_0002.jpg 6-20_110000_粗勇_IMG_0003.jpg 6-20_120000_iPhone_IMG_0100.mov 6-20_120000_iPhone_IMG_0101.mov 6-20_130000_iPhone_IMG_0004.jpg 6-20_143000_X-T5_DSCF0007.jpg "
got=$(cd "$D" && ls | LC_ALL=C sort | tr '\n' ' '); [ "$got" = "$want" ] || { echo "不對：$got"; exit 1; }
[ "$sum0" = "$(cd "$ME" && find . -type f -exec md5sum {} + | sort | md5sum)" ]                        # 手機備份沒動
[ ! -e "$PH/待確認" ]
python3 - <<'P'
import json, os; from pathlib import Path
A = Path(os.environ["T"]) / "vol/docker/photo-sorter"; m = json.loads((A / "display/2024東京/manifest.json").read_text())
v = {x["orig"].split("_")[-1]: x for x in m["items"] if x["kind"] == "video"}; a, b = v["0100.mov"], v["0101.mov"]
assert (a["w"], a["h"]) == (1920, 1080) and (b["w"], b["h"]) == (720, 1280), v
assert all((A / "display/2024東京" / x[k]).exists() for x in v.values() for k in ("file", "poster")) and abs(a["dur"] - 2) < .3
blob = (A / "display/2024東京" / a["file"]).read_bytes(); assert b"+35.7" not in blob, "位置沒清掉"
P
[ -n "$1" ] && cp "$A/display/2024東京/Day2 06-20 深大寺・吉祥寺/"*0100__poster.jpg "$1"
rm "$D/6-20_100000_iPhone_IMG_0001.jpg"                                                              # 假裝被連拍篩選刪掉
bash "$A/run.sh" --execute > "$T/o3" 2>&1; [ ! -e "$D/6-20_100000_iPhone_IMG_0001.jpg" ]                # 不會又跑回來
grep -q "這次做好 0 部" "$A/logs/影片_最新.txt"; [ -f "$A/display/2024東京/Day2 06-20 深大寺・吉祥寺/6-20_120000_iPhone_IMG_0100.mp4" ]
sed -i 's/"IMG_0009"/"IMG_0009","IMG_0101"/' "$A/trips.json"; bash "$A/run.sh" --execute > /dev/null 2>&1   # 之後才說不要：App 拿掉、檔案留著
[ ! -e "$A/display/2024東京/Day2 06-20 深大寺・吉祥寺/6-20_120000_iPhone_IMG_0101.mp4" ]; [ -e "$D/6-20_120000_iPhone_IMG_0101.mov" ]
# ── 家人：本人同意才讀、先給本人挑、說可以才進相簿
nowife() { if ls "$D" | grep -q wife; then echo "不該進相簿"; exit 1; fi; }
W=$T/vol/homes/wife/Photos; C=$W/同意旅行整理; mkdir -p "$W/iPhone/2024/06" "$W/iPhone/2024/01"
python3 - <<'P'
import os, shutil
from pathlib import Path
src = open(Path(os.environ["T"]) / "pic.py").read(); exec(src)
W = T / "vol/homes/wife/Photos/iPhone/2024"; me = T / "vol/homes/alice/Photos/iPhone/2024/06"
pic(W / "06/IMG_7001.jpg", "2024:06:20 10:05:00", seed=71); pic(W / "06/IMG_7002.jpg", "2024:06:20 10:06:00", seed=72); pic(W / "06/IMG_7003.jpg", "2024:06:20 10:07:00", seed=73)
pic(W / "06/IMG_7004.jpg", "2024:06:20 13:00:00", seed=4, q=60, size=(160, 120))      # 先生傳給她的同一張（檔名、大小都不同）：不重複收
pic(W / "06/IMG_7005.jpg", "2024:06:08 10:00:00", seed=75)                            # 旅行前的私人照片
pic(W / "01/IMG_7006.jpg", "2024:06:20 10:08:00", seed=76)                            # 別的月份的資料夾：根本不開
pic(W / "06/IMG_7009.jpg", "2024:06:21 10:00:00", pos=(25.04, 121.56), seed=79, off="+08:00")   # 那幾天人在台北（沒去這趟）
P
sumw=$(cd "$W/iPhone" && find . -type f -exec md5sum {} + | sort | md5sum)
bash "$A/run.sh" --execute > /dev/null 2>&1; [ ! -d "$A/scan/family" ]; nowife              # 沒同意：完全不讀
mkdir "$C"; bash "$A/run.sh" --execute > "$T/o5" 2>&1; cat "$A/logs/家人匯入.txt"
G="$C/2024東京/Day2 06-20 深大寺・吉祥寺"; [ "$(ls "$G" | tr '\n' ' ')" = "6-20_100500_wife_IMG_7001.jpg 6-20_100600_wife_IMG_7002.jpg 6-20_100700_wife_IMG_7003.jpg " ] || { ls "$G"; exit 1; }
nowife; if grep -q "2024/01" "$A/scan/family/wife/scan_cache.json"; then echo "讀到別的月份"; exit 1; fi                            # 還沒說可以：相簿沒有
[ -d "$C/不要" ]; mv "$G/6-20_100600_wife_IMG_7002.jpg" "$C/不要/"; bash "$A/run.sh" --execute > /dev/null 2>&1; nowife; [ ! -e "$G/6-20_100600_wife_IMG_7002.jpg" ]
mkdir "$C/可以了"; bash "$A/run.sh" --execute > /dev/null 2>&1; cat "$A/logs/家人匯入.txt"
[ "$(ls "$D" | grep wife | tr '\n' ' ')" = "6-20_100500_wife_IMG_7001.jpg 6-20_100700_wife_IMG_7003.jpg " ] || { ls "$D"; exit 1; }
[ ! -d "$C/可以了" ]; grep -q wife "$A/display/2024東京/manifest.json"; [ "$sumw" = "$(cd "$W/iPhone" && find . -type f -exec md5sum {} + | sort | md5sum)" ]
rm -rf "$C"; cp "$W/iPhone/2024/06/IMG_7001.jpg" "$W/iPhone/2024/06/IMG_7008.jpg"; bash "$A/run.sh" --execute > /dev/null 2>&1; [ ! -d "$C" ]; [ ! -s "$A/logs/家人匯入.txt" ]   # 收回同意：不再讀
# 省事版：建一個資料夾就直接進相簿；空間快滿時先不加
mkdir "$W/旅行照片直接進相簿"; SORTER_DISPLAY_MB=-1 bash "$A/run.sh" --execute > /dev/null 2>&1; grep -q "快滿" "$A/logs/家人匯入.txt"
python3 -c "import os;exec(open(os.environ['T']+'/pic.py').read());pic(T/'vol/homes/wife/Photos/iPhone/2024/06/IMG_7010.jpg','2024:06:20 15:00:00',seed=80)"
bash "$A/run.sh" --execute > /dev/null 2>&1; cat "$A/logs/家人匯入.txt" | tail -1; ls "$D" | grep -q wife_IMG_7010; [ -z "$(ls -A "$W/旅行照片直接進相簿")" ]
echo "手機匯入＋影片 全部通過"
