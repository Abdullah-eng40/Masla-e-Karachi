#!/usr/bin/env python3
"""Writes the animated SVG pictures used by README.md into docs/assets/.
Pure SVG (CSS + SMIL animation, no script): GitHub shows them animated inside <img>.
Run:  python3 scripts/generate-readme-assets.py     (needs docs/assets/logo.b64 or public/logo-tight.png via sharp; see LOGO below)
"""
import base64, os, subprocess, json

OUT = "docs/assets"
os.makedirs(OUT, exist_ok=True)
LIME, INK, BG, MUTED, LINE, CARD = "#C3FF01", "#F2F2EE", "#0C1010", "#8D8D87", "#262c2c", "#141818"
FONT = "font-family=\"'Segoe UI','Helvetica Neue',Arial,sans-serif\""

# logo (the Masla-e-Karachi wordmark), embedded so the SVG works inside <img>
logo_b64 = subprocess.check_output(["node", "-e", """
const s=require('sharp');
s('public/logo-tight.png').resize({width:560}).png({compressionLevel:9,palette:true,quality:85}).toBuffer().then(b=>process.stdout.write(b.toString('base64')))
"""]).decode()
LOGO = f"data:image/png;base64,{logo_b64}"

def svg(w, h, body, defs="", style=""):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img">
<defs>{defs}<style>{style}</style></defs>
{body}
</svg>
'''

def pin(x, y, color, delay):
    return f'''<g transform="translate({x},{y})">
  <circle r="8" fill="none" stroke="{color}" stroke-width="2"><animate attributeName="r" values="8;30" dur="2.6s" begin="{delay}s" repeatCount="indefinite"/><animate attributeName="opacity" values=".7;0" dur="2.6s" begin="{delay}s" repeatCount="indefinite"/></circle>
  <g><animateTransform attributeName="transform" type="translate" values="0,-14;0,0;0,-4;0,0" keyTimes="0;.5;.75;1" dur=".9s" begin="{delay % 2}s" fill="freeze"/>
  <path d="M0,-30 c-11,0 -18,8 -18,18 c0,13 18,32 18,32 s18,-19 18,-32 c0,-10 -7,-18 -18,-18z" transform="translate(0,-10) scale(.7)" fill="{color}"/>
  <circle cx="0" cy="-22" r="4" fill="{BG}"/></g>
</g>'''

# ------------------------------------------------------------------------------------------------ banner
grid = f'<pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#1a2121" stroke-width="1"/></pattern>'
glow = f'<radialGradient id="glow" cx="82%" cy="95%" r="60%"><stop offset="0" stop-color="{LIME}" stop-opacity=".22"/><stop offset="1" stop-color="{LIME}" stop-opacity="0"/></radialGradient>'
style = f'''
.fu{{opacity:0;animation:fu .9s cubic-bezier(.16,1,.3,1) forwards}}
@keyframes fu{{from{{opacity:0;transform:translateY(16px)}}to{{opacity:1;transform:none}}}}
.d1{{animation-delay:.15s}}.d2{{animation-delay:.45s}}.d3{{animation-delay:.75s}}.d4{{animation-delay:1.05s}}.d5{{animation-delay:1.35s}}
.chip{{fill:none;stroke:#3a4242}}
@keyframes blink{{50%{{opacity:.35}}}}
.live{{animation:blink 1.6s infinite}}
'''
body = f'''
<rect width="1280" height="440" fill="{BG}"/>
<rect width="1280" height="440" fill="url(#g)"/>
<rect width="1280" height="440" fill="url(#glow)"/>
<rect x="0" y="0" width="3" height="440" fill="{LIME}" opacity=".16"><animate attributeName="x" values="0;1280" dur="7s" repeatCount="indefinite"/></rect>
<image class="fu d1" href="{LOGO}" x="60" y="48" width="300" height="146"/>
<text class="fu d2" x="60" y="262" {FONT} font-size="54" font-weight="800" fill="{INK}" letter-spacing="-1">Report the problem.</text>
<text class="fu d3" x="60" y="326" {FONT} font-size="54" font-weight="800" fill="{LIME}" letter-spacing="-1">Hold them accountable.</text>
<text class="fu d4" x="60" y="366" {FONT} font-size="19" fill="{MUTED}">Anonymous civic complaints for Karachi  ·  Masla batao, hisaab lo</text>
<g class="fu d5" {FONT} font-size="12" font-weight="700" letter-spacing="2" fill="{INK}">
  <rect class="chip" x="60" y="388" width="124" height="30" rx="15"/><text x="122" y="408" text-anchor="middle">ANONYMOUS</text>
  <rect class="chip" x="196" y="388" width="96" height="30" rx="15"/><text x="244" y="408" text-anchor="middle">PUBLIC</text>
  <rect class="chip" x="304" y="388" width="140" height="30" rx="15"/><text x="374" y="408" text-anchor="middle">ACCOUNTABLE</text>
</g>
<g class="fu d3">
  <rect x="770" y="60" width="440" height="320" rx="28" fill="{CARD}" stroke="{LINE}"/>
  <text x="800" y="98" {FONT} font-size="12" font-weight="700" letter-spacing="2.4" fill="{MUTED}">EVERY REPORT BECOMES A MAP PIN</text>
  <circle class="live" cx="1176" cy="94" r="4" fill="{LIME}"/>
  <rect x="796" y="116" width="388" height="200" rx="14" fill="#0e1313" stroke="#1d2424"/>
  <path d="M796 270 C 900 250, 960 200, 1040 190 S 1150 130, 1184 120" fill="none" stroke="{LIME}" stroke-opacity=".55" stroke-width="3" stroke-dasharray="8 8"><animate attributeName="stroke-dashoffset" values="0;-32" dur="1.2s" repeatCount="indefinite"/></path>
  <path d="M796 180 H1184 M900 116 V316 M1040 116 V316" stroke="#1d2424" stroke-width="2"/>
  {pin(880,236,INK,0.2)}{pin(990,176,"#FFB020",0.9)}{pin(1100,150,LIME,1.6)}{pin(1040,270,INK,2.2)}
  <rect x="800" y="330" width="86" height="26" rx="13" fill="none" stroke="#3a4242"/><text x="843" y="348" text-anchor="middle" {FONT} font-size="11" font-weight="700" letter-spacing="1.5" fill="{INK}">PENDING</text>
  <rect x="896" y="330" width="116" height="26" rx="13" fill="none" stroke="#FFB020"/><text x="954" y="348" text-anchor="middle" {FONT} font-size="11" font-weight="700" letter-spacing="1.5" fill="#FFB020">IN PROGRESS</text>
  <rect x="1022" y="330" width="120" height="26" rx="13" fill="none" stroke="{LIME}"/><text x="1082" y="348" text-anchor="middle" {FONT} font-size="11" font-weight="700" letter-spacing="1.5" fill="{LIME}">RESOLVED</text>
</g>
'''
open(f"{OUT}/banner.svg", "w").write(svg(1280, 440, body, grid + glow, style))

# ------------------------------------------------------------------------------------------------ flow
nodes = [
  ("1", "Report", "Category, pin, photo.\nNo login, no name."),
  ("2", "Moderate", "A human checks it.\nPhoto data wiped."),
  ("3", "Authority", "Routed by category\nand town. 7 days."),
  ("4", "Verify", "Neighbours vote:\nreally fixed?"),
  ("5", "Resolved", "Before / after.\nRanking updates."),
]
xs = [150, 395, 640, 885, 1130]
fstyle = f'''
.n{{opacity:0;animation:fu .8s cubic-bezier(.16,1,.3,1) forwards}}
@keyframes fu{{from{{opacity:0;transform:translateY(14px)}}to{{opacity:1;transform:none}}}}
'''
fb = f'<rect width="1280" height="300" fill="{BG}"/>'
fb += f'<path id="p" d="M150 100 H1130" stroke="#2a3232" stroke-width="3" fill="none"/>'
fb += f'<path d="M150 100 H1130" stroke="{LIME}" stroke-width="3" fill="none" stroke-dasharray="980" stroke-dashoffset="980"><animate attributeName="stroke-dashoffset" values="980;0;0;980" keyTimes="0;.7;.95;1" dur="9s" repeatCount="indefinite"/></path>'
for i, (x, (num, title, cap)) in enumerate(zip(xs, nodes)):
    last = i == 4
    fb += f'''<g class="n" style="animation-delay:{.2+i*.25}s">
  <circle cx="{x}" cy="100" r="34" fill="{LIME if last else CARD}" stroke="{LIME}" stroke-width="3"/>
  <circle cx="{x}" cy="100" r="34" fill="none" stroke="{LIME}" stroke-width="2"><animate attributeName="r" values="34;56" dur="9s" begin="{i*1.4}s" repeatCount="indefinite" keyTimes="0;1" calcMode="linear" restart="always"/><animate attributeName="opacity" values="0;.7;0" keyTimes="0;.05;.3" dur="9s" begin="{i*1.4}s" repeatCount="indefinite"/></circle>
  <text x="{x}" y="110" text-anchor="middle" {FONT} font-size="30" font-weight="800" fill="{BG if last else LIME}">{num}</text>
  <text x="{x}" y="172" text-anchor="middle" {FONT} font-size="22" font-weight="800" fill="{INK}">{title}</text>
  <text x="{x}" y="200" text-anchor="middle" {FONT} font-size="15" fill="{MUTED}">{cap.splitlines()[0]}</text>
  <text x="{x}" y="222" text-anchor="middle" {FONT} font-size="15" fill="{MUTED}">{cap.splitlines()[1]}</text>
</g>'''
fb += f'<circle r="9" fill="{LIME}"><animateMotion dur="9s" repeatCount="indefinite" keyPoints="0;1;1" keyTimes="0;.7;1" calcMode="linear"><mpath href="#p"/></animateMotion></circle>'
fb += f'''<g class="n" style="animation-delay:1.6s"><rect x="560" y="246" width="160" height="30" rx="15" fill="none" stroke="#ff5a5a"/><text x="640" y="266" text-anchor="middle" {FONT} font-size="12" font-weight="800" letter-spacing="2" fill="#ff5a5a">7 DAYS → OVERDUE</text></g>'''
open(f"{OUT}/flow.svg", "w").write(svg(1280, 300, fb, "", fstyle))

# ------------------------------------------------------------------------------------------------ features
def icon(kind):
    s = f'fill="none" stroke="{LIME}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"'
    return {
      "lock": f'<g {s}><rect x="6" y="16" width="28" height="20" rx="5"/><path d="M12 16v-4a8 8 0 0116 0v4"/></g>',
      "map": f'<g {s}><path d="M20 36s12-11 12-20a12 12 0 10-24 0c0 9 12 20 12 20z"/><circle cx="20" cy="16" r="4"/></g>',
      "route": f'<g {s}><circle cx="9" cy="10" r="4"/><circle cx="31" cy="30" r="4"/><path d="M13 10h10a6 6 0 010 12H17a6 6 0 000 12h10"/></g>',
      "shield": f'<g {s}><path d="M20 4l14 5v10c0 9-6 15-14 18C12 34 6 28 6 19V9z"/><path d="M13 20l5 5 9-10"/></g>',
      "vote": f'<g {s}><circle cx="20" cy="20" r="15"/><path d="M12 20l6 6 11-12"/></g>',
      "people": f'<g {s}><circle cx="14" cy="14" r="5"/><circle cx="28" cy="16" r="4"/><path d="M4 33c0-6 4-10 10-10s10 4 10 10M24 25c5 0 10 3 10 8"/></g>',
      "bars": f'<g {s}><path d="M6 34V20M17 34V8M28 34V26"/><path d="M4 36h32"/></g>',
      "globe": f'<g {s}><circle cx="20" cy="20" r="15"/><ellipse cx="20" cy="20" rx="6" ry="15"/><path d="M5 20h30"/></g>',
    }[kind]
cards = [
 ("lock","Anonymous by design","No account, no phone. Photo","EXIF and GPS are wiped."),
 ("map","Live public map","Every approved report is a pin","with a status timeline."),
 ("route","Smart routing","Category + town decide which","authority must respond."),
 ("shield","Moderation queue","Nothing goes public unchecked.","Every decision is audit-logged."),
 ("vote","Community verification","Neighbours vote on the before","and after photos."),
 ("people","Helpers &amp; credit","NGOs and volunteers who fix","things earn public credit."),
 ("bars","Ranked on results","Resolved %, speed, overdue,","reopened. Likes do not count."),
 ("globe","Urdu + English, PWA","Full RTL, three themes,","installable on the phone."),
]
cb = f'<rect width="1280" height="520" fill="{BG}"/>'
for i, (ic, t, l1, l2) in enumerate(cards):
    x = 30 + (i % 4) * 310
    y = 20 + (i // 4) * 250
    cb += f'''<g class="n" style="animation-delay:{.1+i*.12}s">
 <rect x="{x}" y="{y}" width="290" height="230" rx="22" fill="{CARD}" stroke="{LINE}"/>
 <rect x="{x+24}" y="{y+24}" width="64" height="64" rx="16" fill="#1d2410" stroke="#3b4a12"/>
 <g transform="translate({x+36},{y+36})">{icon(ic)}</g>
 <text x="{x+24}" y="{y+132}" {FONT} font-size="21" font-weight="800" fill="{INK}">{t}</text>
 <text x="{x+24}" y="{y+166}" {FONT} font-size="15" fill="{MUTED}">{l1}</text>
 <text x="{x+24}" y="{y+188}" {FONT} font-size="15" fill="{MUTED}">{l2}</text>
 <rect x="{x+24}" y="{y+208}" width="40" height="3" rx="1.5" fill="{LIME}"><animate attributeName="width" values="12;96;12" dur="4s" begin="{i*.3}s" repeatCount="indefinite"/></rect>
</g>'''
open(f"{OUT}/features.svg", "w").write(svg(1280, 520, cb, "", fstyle))

# ------------------------------------------------------------------------------------------------ stats
stats = [("6", "authorities routed"), ("8", "problem categories"), ("2", "languages · EN / UR"), ("3", "themes"), ("1050+", "unit tests")]
sb = f'<rect width="1280" height="170" fill="{BG}"/>'
for i, (n, l) in enumerate(stats):
    x = 128 + i * 256
    sb += f'''<g class="n" style="animation-delay:{i*.15}s"><text x="{x}" y="86" text-anchor="middle" {FONT} font-size="64" font-weight="800" fill="{LIME}" letter-spacing="-2">{n}</text>
<text x="{x}" y="122" text-anchor="middle" {FONT} font-size="15" fill="{MUTED}" letter-spacing="1">{l}</text>
<rect x="{x-24}" y="140" width="48" height="3" rx="1.5" fill="{LIME}" opacity=".6"><animate attributeName="width" values="48;120;48" dur="5s" begin="{i*.4}s" repeatCount="indefinite"/><animate attributeName="x" values="{x-24};{x-60};{x-24}" dur="5s" begin="{i*.4}s" repeatCount="indefinite"/></rect></g>'''
open(f"{OUT}/stats.svg", "w").write(svg(1280, 170, sb, "", fstyle))

# ------------------------------------------------------------------------------------------------ divider + footer
open(f"{OUT}/divider.svg", "w").write(svg(1280, 10, f'<rect y="4" width="1280" height="2" fill="{LINE}"/><rect y="3" width="160" height="4" rx="2" fill="{LIME}"><animate attributeName="x" values="-160;1280" dur="3.5s" repeatCount="indefinite"/></rect>'))
fo = f'''<rect width="1280" height="200" fill="{BG}"/><rect width="1280" height="200" fill="url(#g)"/>
<image href="{LOGO}" x="520" y="22" width="240" height="117"/>
<text x="640" y="170" text-anchor="middle" {FONT} font-size="18" font-weight="700" letter-spacing="4" fill="{LIME}">MASLA BATAO, HISAAB LO.</text>
<rect x="520" y="182" width="240" height="2" fill="{LIME}" opacity=".5"><animate attributeName="width" values="0;240;0" dur="4s" repeatCount="indefinite"/><animate attributeName="x" values="640;520;640" dur="4s" repeatCount="indefinite"/></rect>'''
open(f"{OUT}/footer.svg", "w").write(svg(1280, 200, fo, grid))
print("assets written to", OUT)
