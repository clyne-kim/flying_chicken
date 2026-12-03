"""앱 아이콘 · 스플래시 생성기: 마스터를 렌더하고 iOS · Android 리소스로 내보낸다.

사용법 (macOS, Google Chrome · Pillow 필요, 글꼴은 Google Fonts에서 받는다):
    python3 tools/app-art/make.py

캐릭터 수치와 색은 src/ui/figures.ts · config.ts 를 옮긴 것 (눈의 흰 하이라이트만 아이콘용으로 추가).
"""
import json, subprocess, tempfile, pathlib
import math
from PIL import Image, ImageDraw

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = HERE / "master"
RES = ROOT / "android/app/src/main/res"
XC = ROOT / "ios/App/App/Assets.xcassets"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
INK, ACCENT, AIM, CREAM, WALL = "#3A2A1E", "#FF9A3C", "#E8762B", "#FFF4E0", "#6B4423"
PAD = 200  # 새 headless 모드의 뷰포트 높이 오차를 흡수하고 잘라낸다

def render(svg_body, w, h, path, alpha=False):
    html = f"""<!doctype html><meta charset=utf-8>
<link href="https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@700;800&display=block" rel=stylesheet>
<style>html,body{{margin:0;padding:0;overflow:hidden;background:transparent}}svg{{display:block}}
text{{font-family:'M PLUS Rounded 1c';font-weight:800}}</style>
<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{svg_body}</svg>"""
    with tempfile.TemporaryDirectory() as d:
        page, shot = pathlib.Path(d, "p.html"), pathlib.Path(d, "s.png")
        page.write_text(html)
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
            "--force-device-scale-factor=1", f"--window-size={w},{h+PAD}",
            "--default-background-color=00000000", "--virtual-time-budget=8000",
            f"--user-data-dir={d}/profile", f"--screenshot={shot}", page.as_uri()],
            check=True, capture_output=True, timeout=90)
        im = Image.open(shot).convert("RGBA").crop((0, 0, w, h))
        (im if alpha else im.convert("RGB")).save(path)
    print(path.name)

def g(x, y, s, body, rot=0):
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({s})">{body}</g>'

def circle(x, y, r, fill, sw=0):
    st = f' stroke="{INK}" stroke-width="{sw}"' if sw else ""
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"{st}/>'

def hen(face_rot=0):
    comb = circle(-11,-36,10,"#E8463B",4)+circle(2,-40,11,"#E8463B",4)+circle(14,-34,9,"#E8463B",4)
    face = (f'<path d="M32 -18L48 -9L32 0Z" fill="{ACCENT}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            + circle(16,-10,5,INK) + circle(17.6,-11.8,1.6,"#fff"))
    return comb + circle(0,0,34,"#fff",5) + circle(8,8,6,"#FFC2B0") + f'<g transform="rotate({face_rot})">{face}</g>'

def egg(nest=True):
    n = f'<ellipse cx="0" cy="26" rx="46" ry="15" fill="#C08A4E" stroke="{INK}" stroke-width="4"/>' if nest else ""
    return n + (f'<ellipse cx="0" cy="-2" rx="24" ry="31.5" fill="#FFFDF7" stroke="{INK}" stroke-width="5"/>'
                + circle(-7,-6,3,"#E9D7B8") + circle(6,8,4,"#E9D7B8"))

def dots(pts, spacing, r, color, fade=0.0):
    """꺾은선을 따라 일정 간격의 점"""
    out, carry, seq = [], 0, []
    for (x0,y0),(x1,y1) in zip(pts, pts[1:]):
        L = math.hypot(x1-x0, y1-y0); d = carry
        while d < L:
            seq.append((x0+(x1-x0)*d/L, y0+(y1-y0)*d/L)); d += spacing
        carry = d - L
    for i,(x,y) in enumerate(seq):
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{color}" opacity="{1-fade*i/len(seq):.2f}"/>')
    return "".join(out)

# ───────── 아이콘: 풀밭 위 엄마닭 (배경 / 전경 분리) ─────────
def rect(fill): return f'<rect width="1024" height="1024" fill="{fill}"/>'

def icon_bg(lift=0):
    return (rect("#FFE3B0") + circle(512,470,390,"#FFEFD0")
            + f'<path d="M-20 {790-lift}Q512 {690-lift} 1044 {790-lift}V1044H-20Z" fill="#9FD36A" stroke="{INK}" stroke-width="14"/>')

def icon_fg():
    return g(480, 585, 8.4, hen(), -10)

ANDROID_LIFT = 70      # Android는 가운데 2/3만 보이므로 풀밭을 올린다
ANDROID_SCALE = 0.68   # 전경이 안전 원(66/108dp) 안에 들어오는 배율

# ───────── 스플래시: 타이틀 화면과 같은 구도 (2732², 세로 폰에서 보이는 가운데 안에 배치) ─────────
def logo(y, size, ink, accent):
    return (f'<text x="1366" y="{y}" font-size="{size}" text-anchor="middle" fill="{ink}">Flying</text>'
            f'<text x="1366" y="{y+size*1.08}" font-size="{size}" text-anchor="middle" fill="{accent}">Chicken</text>')

def full(fill): return f'<rect width="2732" height="2732" fill="{fill}"/>'

def sp1(dark=False):  # 타이틀 화면과 같은 구도
    bg, ink, acc = ("#1F1915","#F7EBD8",ACCENT) if dark else (CREAM, INK, "#D0621C")
    p0,p1,p2 = (900,1900),(1330,1050),(1790,1720)
    q = [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0], (1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in [i/200 for i in range(201)]]
    return full(bg) + logo(870, 280, ink, acc) + dots(q, 74, 15, AIM, .6) + g(1790,1790,3.2,egg()) + g(1245,1520,4.8,hen(),-20)

def fit(svg):
    """바탕은 그대로 두고 내용만 중앙 기준으로 줄여 세로 폰 좌우 여백을 확보한다"""
    bg, rest = svg.split("/>", 1)
    return bg + "/>" + f'<g transform="translate(1366 1366) scale(.82) translate(-1366 -1366)">{rest}</g>'

# ───────── 마스터 렌더 ─────────
def masters():
    OUT.mkdir(exist_ok=True)
    render(icon_bg() + icon_fg(), 1024, 1024, OUT/"icon_1024.png")
    render(icon_bg(ANDROID_LIFT), 1024, 1024, OUT/"icon_android_background.png")
    render(g(512, 512, ANDROID_SCALE, f'<g transform="translate(-512 -512)">{icon_fg()}</g>'), 1024, 1024,
           OUT/"icon_android_foreground.png", alpha=True)
    render(fit(sp1(False)), 2732, 2732, OUT/"splash_light_2732.png")
    render(fit(sp1(True)), 2732, 2732, OUT/"splash_dark_2732.png")

# ───────── 네이티브 리소스로 내보내기 ─────────
def load(name): return Image.open(OUT/name)

def resize(im, size): return im.resize(size, Image.LANCZOS)

def cover(im, w, h):
    """정사각 마스터를 가운데 기준으로 잘라 w×h를 채운다"""
    s = max(w, h)
    big = resize(im, (s, s))
    x, y = (s - w) // 2, (s - h) // 2
    return big.crop((x, y, x + w, y + h))

def shaped(im, size, round_):
    """API 25 이하용 아이콘: 둥근 사각 또는 원"""
    big = size * 4
    mask = Image.new("L", (big, big), 0)
    d = ImageDraw.Draw(mask)
    m = big // (24 if round_ else 12)
    box = (m, m, big - m - 1, big - m - 1)
    d.ellipse(box, fill=255) if round_ else d.rounded_rectangle(box, radius=big // 10, fill=255)
    out = resize(im, (size, size)).convert("RGBA")
    out.putalpha(resize(mask, (size, size)))
    return out

# iOS는 실행 화면 이미지가 25MB(디코드 크기)를 넘으면 표시하지 않는다: 2732²(약 30MB)는 안 되고 2048²(약 17MB)
IOS_SPLASH = 2048

def export_ios():
    load("icon_1024.png").convert("RGB").save(XC/"AppIcon.appiconset/AppIcon-512@2x.png")
    d = XC/"Splash.imageset"
    light, dark = (resize(load(f"splash_{m}_2732.png").convert("RGB"), (IOS_SPLASH, IOS_SPLASH)) for m in ("light", "dark"))
    images = []
    for scale, suffix in (("1x", "-2"), ("2x", "-1"), ("3x", "")):
        for mode, im in (("", light), ("-dark", dark)):
            name = f"splash-{IOS_SPLASH}x{IOS_SPLASH}{suffix}{mode}.png"
            im.save(d/name, optimize=True)
            entry = {"idiom": "universal", "filename": name, "scale": scale}
            if mode:
                entry["appearances"] = [{"appearance": "luminosity", "value": "dark"}]
            images.append(entry)
    (d/"Contents.json").write_text(json.dumps({"images": images, "info": {"version": 1, "author": "xcode"}}, indent=2) + "\n")

def export_android_icons():
    bg, fg = load("icon_android_background.png").convert("RGBA"), load("icon_android_foreground.png").convert("RGBA")
    full = bg.copy()
    full.alpha_composite(fg)
    visible = full.crop((171, 171, 853, 853))  # 108dp 중 가운데 72dp
    for density, k in (("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)):
        d = RES/f"mipmap-{density}"
        layer, legacy = round(108 * k), round(48 * k)
        resize(bg, (layer, layer)).convert("RGB").save(d/"ic_launcher_background.png", optimize=True)
        resize(fg, (layer, layer)).save(d/"ic_launcher_foreground.png", optimize=True)
        shaped(visible, legacy, False).save(d/"ic_launcher.png", optimize=True)
        shaped(visible, legacy, True).save(d/"ic_launcher_round.png", optimize=True)

def export_android_splash():
    light, dark = load("splash_light_2732.png").convert("RGB"), load("splash_dark_2732.png").convert("RGB")
    # drawable, drawable-port-hdpi … → drawable-night, drawable-port-night-hdpi …
    for p in sorted(RES.glob("drawable*/splash.png")):
        name = p.parent.name
        if "night" in name:
            continue
        w, h = Image.open(p).size
        parts = name.split("-")
        at = 2 if len(parts) > 1 and parts[1] in ("port", "land") else 1
        night = RES/"-".join(parts[:at] + ["night"] + parts[at:])
        night.mkdir(exist_ok=True)
        cover(light, w, h).save(p, optimize=True)
        cover(dark, w, h).save(night/"splash.png", optimize=True)

if __name__ == "__main__":
    masters()
    export_ios()
    export_android_icons()
    export_android_splash()
