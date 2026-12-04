#!/usr/bin/env python3
"""Build the curated, web-sized photo set used by the site design.

Every name below becomes WebP files in assets/img/:
  <name>-800.webp    (small cards, phones)
  <name>-1200.webp   (cards on retina screens, phones at 3x)
  <name>-1600.webp   (large: heroes, full-bleed sections)
  <name>-2000.webp   (only when the source is at least 1900 px on its long edge)
  <name>-240.webp    (a 240 px square thumbnail for small list images)
The number is the cap on the long edge; a photo is never enlarged, so a
1616 px source gives a 1616 px "-1600" file. Pages list the real widths in
their srcset (tools/sync_srcset.py fills them in).

The sources are the photographer's "web size" downloads (about 1600 to 1920 px).
That is the main limit on sharpness on large retina screens: replace a source
with the full-resolution original and re-run to get sharper photos everywhere.

To swap a photo, change its source path and re-run from the atlaboweb/ folder:
  python3 tools/build_images.py            # only changed photos
  python3 tools/build_images.py --force    # rebuild everything
  python3 tools/sync_srcset.py             # then refresh the pages' srcsets
Requires Pillow (pip install pillow). Uses cwebp (brew install webp) when it is
installed, for sharper colour edges; falls back to Pillow otherwise.
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "img"

G = "gallery/ገና ‘26/"
CHUCH = "gallery/abochuchbeal-photo-download-1of1/Highlights/"
HOS = "gallery/hosanna25mhagmk-photo-download-1of1/Highlights/"
MHAGMK = "gallery/mhagmk-photo-download-1of1/Highlights/"
AMETU = "gallery/aboametubeal-31625-photo-download-1of1/Highlights/"
GUBAYE = "gallery/churchgubaye-3125-photo-download-1of1/Highlights/"

PHOTOS = {
    # Heroes and big moments
    "hero-candles": G + "118-_DSC0422.jpg",
    "hero-mezmur": CHUCH + "8B5DE258-8E11-49CB-A99F-C9DB43345D17.jpeg",
    "candle": G + "88-_DSC0415.jpg",
    "procession": "images/tabotpicturedeacons.jpg",
    "altar": "images/35B55714-8725-4B00-B35D-CCED170D8F2D.jpeg",
    "dome": "images/abodomepic.png",
    "chandelier": CHUCH + "E6214DD9-3194-4C90-9F15-8D78CB8D5AC3.jpeg",
    "hero-raise": CHUCH + "56E0A863-B385-492A-90B7-C873E1640057.jpeg",
    "altar-feast": CHUCH + "867544B4-D226-415B-8AC5-997BB5CCF48C.jpeg",
    # Worship
    "kebero": G + "25-_DSC0282.jpg",
    "kebero-icons": G + "124-_DSC0051.jpg",
    "kebero-mary": G + "127-_DSC0053.jpg",
    "deacons-tsenatsel": AMETU + "245C3621-F505-4586-AD75-BDD1122E0AFD.jpeg",
    "deacons-crowns": MHAGMK + "4FB0D071-7554-41B0-BD15-36D34B6D8F44.jpeg",
    "drum-boy": AMETU + "E888061E-25EE-48AB-96DE-45C157D018A8.jpeg",
    "priest-cross": "images/C9A0BE00-26A7-46E4-9270-D090A8423A66.jpeg",
    "priest-blessing": CHUCH + "EAA02A91-CDFD-44D3-96D9-0C718A9B6746.jpeg",
    "palm": HOS + "8AAA221E-A3C7-407D-A6C4-FDB0541E0C69.jpeg",
    "hosanna-blue": HOS + "FC8E1687-5604-4371-B0C7-B26DBA1360CE.jpeg",
    # People
    "father-child": G + "55-_DSC0134.jpg",
    "mother-daughter-candles": G + "22-_DSC0406.jpg",
    "elder-women": G + "142-_DSC0396.jpg",
    "hosanna-smile": HOS + "303E9359-4990-42C2-8F44-26FF0E1E0723.jpeg",
    "youth-joy": MHAGMK + "2009E757-15C3-4E3D-99BF-00E3CAEB9190.jpeg",
    "reading-netela": MHAGMK + "33C430D7-E4B9-494D-8DE5-F05CFCE288C4.jpeg",
    "family-baby": CHUCH + "5A71C533-6B73-4214-A724-FA85653B08D5.jpeg",
    "mothers-baby": CHUCH + "04B70CCA-FC65-477C-A86A-06FBCAB0FDD4.jpeg",
    "boys-smiling": CHUCH + "AD3DC13C-2599-4A23-BF44-02ED3DC54AC2.jpeg",
    "little-boys": CHUCH + "5DE5538E-D684-4009-B05A-4EDBDCDB60D5.jpeg",
    # Sunday School and youth
    "blue-choir-flags": CHUCH + "79D2D15D-FD41-4DA1-A173-B8BF98573437.jpeg",
    "blue-choir-singing": CHUCH + "40500E74-B5EA-44EA-8306-6FDEC0E8F929.jpeg",
    "blue-choir-row": CHUCH + "8AF5064C-1EBE-4997-825C-43556058E188.jpeg",
    "gubaye-smiles": GUBAYE + "44BEF1DA-55BC-4BC0-BF63-C080C5BAB4F4.jpeg",
    "gubaye-speaker": GUBAYE + "1E10EE8C-9662-4C96-9991-ECC9DF04D7D4.jpeg",
    "gubaye-notes": GUBAYE + "477B651E-62AE-47EB-BB03-D502DD5C5669.jpeg",
    # Clergy portraits (About page)
    "clergy-1": "images/melakehpfp.png",
    "clergy-2": "images/megabih.png",
    "clergy-3": "images/LTpfp.png",
    "clergy-4": "images/_DSC0308.jpg",
    # Icon paintings for the calendar and the monthly feasts (sources copied
    # from the Folio app's artwork, images/icons/)
    "icon-abo": "images/icons/abo.jpg",
    "icon-michael": "images/icons/michael.jpg",
    "icon-mary": "images/icons/mary.jpg",
    "icon-nativity": "images/icons/nativity.jpg",
    "icon-trinity": "images/icons/trinity.jpg",
    "icon-kidane": "images/icons/kidane.jpg",
    "icon-gabriel": "images/icons/gabriel.jpg",
    "icon-george": "images/icons/george.png",
    "icon-tekle": "images/icons/tekle.jpg",
    "icon-medhanealem": "images/icons/medhanealem.jpg",
    "icon-lideta": "images/icons/lideta.jpg",
    "icon-aregawi": "images/icons/aregawi.jpg",
}

# long-edge cap -> WebP quality
TIERS = {800: 84, 1200: 84, 1600: 86, 2000: 86}
XL_MIN = 1900  # the 2000 tier is only made from sources at least this large
CWEBP = shutil.which("cwebp")


def encode(img: Image.Image, target: Path, quality: int) -> None:
    if CWEBP:
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "in.png"
            img.save(src, "PNG", compress_level=1)
            subprocess.run(
                [CWEBP, "-quiet", "-q", str(quality), "-m", "6", "-sharp_yuv", "-mt", "-metadata", "none", str(src), "-o", str(target)],
                check=True,
            )
    else:
        img.save(target, "WEBP", quality=quality, method=6)


def build(name: str, src: str, force: bool) -> None:
    path = ROOT / src
    with Image.open(path) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        long_edge = max(im.size)
        for cap, quality in TIERS.items():
            if cap == 2000 and long_edge < XL_MIN:
                stale = OUT / f"{name}-2000.webp"
                if stale.exists():
                    stale.unlink()
                continue
            target = OUT / f"{name}-{cap}.webp"
            if not force and target.exists() and target.stat().st_mtime > path.stat().st_mtime:
                continue
            copy = im.copy()
            # Re-encode at full size when the source is within ~8% of the cap:
            # a tiny downscale only softens the photo.
            if long_edge > cap * 1.08:
                copy.thumbnail((cap, cap), Image.LANCZOS)
                # Resizing softens edges a little; give some of it back.
                copy = copy.filter(ImageFilter.UnsharpMask(radius=0.8, percent=45, threshold=2))
            encode(copy, target, quality)
        # small square-ish thumbnail for lists (the calendar's "Coming up")
        thumb = OUT / f"{name}-240.webp"
        if force or not thumb.exists() or thumb.stat().st_mtime < path.stat().st_mtime:
            t = ImageOps.fit(im, (240, 240), Image.LANCZOS, centering=(0.5, 0.35))
            encode(t, thumb, 80)


def main() -> None:
    force = "--force" in sys.argv
    OUT.mkdir(parents=True, exist_ok=True)
    for name, src in PHOTOS.items():
        build(name, src, force)
        print(f"ok  {name}")


if __name__ == "__main__":
    main()
