#!/usr/bin/env python3
"""Convert PNG files to MUGEN SFF v2.1 and DEF formats.

Dependencies: pip install Pillow
Python 3.6+ required

Usage:
    png_to_sff.py -o NAME [options] PNG_FILES...

Examples:
    # Single sprite
    python png_to_sff.py -o mychar stand.png

    # Multiple sprites, auto group/image from filenames (G_I_name.png)
    python png_to_sff.py -o mychar 0_0_stand.png 0_1_walk.png 5_0_intro.png

    # Set axis (pivot point at center of 64x64 sprite)
    python png_to_sff.py -o mychar --axis 32,32 *.png

    # Stage mode
    python png_to_sff.py -o mybg --stage --name "My Stage" bg.png
"""

import argparse
import io
import re
import struct
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    print("ERROR: Pillow is required. Install it with: pip install Pillow", file=sys.stderr)
    sys.exit(1)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

SFF_SIGNATURE   = b"ElecbyteSpr\x00"       # 12 bytes
SFF_VERSION     = bytes([0, 0, 1, 2])       # verlo3, verlo2, verlo1, verhi = v2.1
SFF_COMPAT_VER  = bytes([0, 0, 0, 2])       # compatible with SFF v2.0
SFF_HEADER_SIZE = 512

# Sprite node: groupno, imageno, width, height, axisx, axisy, linkedindex,
#              fmt, coldepth, offset, datalength, palindex, flags
SPRITE_NODE_FMT  = "<HHHHhhHBBIIHH"
SPRITE_NODE_SIZE = struct.calcsize(SPRITE_NODE_FMT)

FMT_PNG32       = 12    # PNG32 = raw RGBA PNG bytes stored in tdata
COLDEPTH_PNG32  = 32

assert SPRITE_NODE_SIZE == 28, (
    f"SPRITE_NODE_FMT yields {SPRITE_NODE_SIZE} bytes, expected 28. "
    "Check the format string."
)

# ---------------------------------------------------------------------------
# Data class
# ---------------------------------------------------------------------------

class SpriteEntry:
    """Holds all data for a single SFF sprite node."""

    def __init__(self, group: int, image: int, path: Path,
                 axisx: int = 0, axisy: int = 0):
        self.group  = group
        self.image  = image
        self.path   = path
        self.axisx  = axisx
        self.axisy  = axisy
        # Populated by load_sprites()
        self.width: int   = 0
        self.height: int  = 0
        self.png_bytes: bytes = b""
        # Populated by write_sff()
        self._tdata_offset: int = 0
        self._tdata_length: int = 0

# ---------------------------------------------------------------------------
# Filename parsing
# ---------------------------------------------------------------------------

_FILENAME_RE = re.compile(r'^(-?\d+)_(-?\d+)_.+\.png$', re.IGNORECASE)


def parse_filename(path: Path):
    """Return (group, image) if filename matches G_I_*.png, else None."""
    m = _FILENAME_RE.match(path.name)
    if m:
        return int(m.group(1)), int(m.group(2))
    return None

# ---------------------------------------------------------------------------
# Loading
# ---------------------------------------------------------------------------

def load_sprites(paths, default_group: int,
                 axisx: int, axisy: int) -> list:
    """Open each PNG, convert to RGBA, re-encode to PNG bytes, return entries."""
    entries = []
    image_counter = {}  # group -> next auto image number

    for path in paths:
        path = Path(path)

        if not path.exists():
            print(f"ERROR: File not found: {path}", file=sys.stderr)
            sys.exit(1)

        if path.suffix.lower() != ".png":
            print(f"WARNING: {path.name} is not a .png file, skipping.")
            continue

        parsed = parse_filename(path)
        if parsed:
            group, image = parsed
        else:
            group = default_group
            image = image_counter.get(group, 0)

        # Advance auto-counter for this group past the assigned number
        image_counter[group] = max(image_counter.get(group, 0), image + 1)

        try:
            img = Image.open(path).convert("RGBA")
        except Exception as exc:
            print(f"ERROR: Cannot open {path}: {exc}", file=sys.stderr)
            sys.exit(1)

        buf = io.BytesIO()
        img.save(buf, format="PNG")
        png_bytes = buf.getvalue()

        entry = SpriteEntry(group, image, path, axisx=axisx, axisy=axisy)
        entry.width      = img.width
        entry.height     = img.height
        entry.png_bytes  = png_bytes
        entries.append(entry)

        print(f"  {path.name}: {img.width}x{img.height} "
              f"group={group} image={image}")

    if not entries:
        print("ERROR: No valid PNG files to process.", file=sys.stderr)
        sys.exit(1)

    # Warn about duplicate (group, image) pairs
    seen = {}
    for entry in entries:
        key = (entry.group, entry.image)
        if key in seen:
            print(
                f"WARNING: Duplicate group={entry.group} image={entry.image} "
                f"in {entry.path.name} (first seen in {seen[key].name})",
                file=sys.stderr,
            )
        seen[key] = entry.path

    return entries

# ---------------------------------------------------------------------------
# SFF writer
# ---------------------------------------------------------------------------

def write_sff(entries: list, output_path) -> None:
    """Write sprites to an SFF v2.1 file."""
    output_path = Path(output_path)
    num_sprites = len(entries)

    # --- Layout offsets ---
    sprite_list_offset = SFF_HEADER_SIZE
    sprite_list_size   = SPRITE_NODE_SIZE * num_sprites
    ldata_offset       = sprite_list_offset + sprite_list_size
    ldata_length       = 0   # no palette data for PNG32
    tdata_offset       = ldata_offset + ldata_length

    # --- Build tdata and record per-sprite positions ---
    tdata = bytearray()
    for entry in entries:
        entry._tdata_offset = len(tdata)
        entry._tdata_length = len(entry.png_bytes)
        tdata.extend(entry.png_bytes)
    tdata_length = len(tdata)

    # --- Build 512-byte header ---
    header = bytearray(SFF_HEADER_SIZE)

    header[0x00:0x0C] = SFF_SIGNATURE
    header[0x0C:0x10] = SFF_VERSION
    header[0x10:0x14] = SFF_COMPAT_VER
    # 0x14-0x23: reserved zeros

    struct.pack_into("<I", header, 0x24, sprite_list_offset)
    struct.pack_into("<I", header, 0x28, num_sprites)
    struct.pack_into("<I", header, 0x2C, 0)              # palette list offset (none)
    struct.pack_into("<I", header, 0x30, 0)              # palette count
    struct.pack_into("<I", header, 0x34, ldata_offset)
    struct.pack_into("<I", header, 0x38, ldata_length)
    struct.pack_into("<I", header, 0x3C, tdata_offset)
    struct.pack_into("<I", header, 0x40, tdata_length)
    # 0x44-0x1FF: padding zeros

    # --- Build sprite node list ---
    sprite_nodes = bytearray()
    for entry in entries:
        node = struct.pack(
            SPRITE_NODE_FMT,
            entry.group,            # groupno     H
            entry.image,            # imageno     H
            entry.width,            # width       H
            entry.height,           # height      H
            entry.axisx,            # axisx       h  (signed)
            entry.axisy,            # axisy       h  (signed)
            0,                      # linkedindex H  (not linked)
            FMT_PNG32,              # fmt         B  = 12
            COLDEPTH_PNG32,         # coldepth    B  = 32
            entry._tdata_offset,    # offset      I  (relative to tdata start)
            entry._tdata_length,    # datalength  I
            0,                      # palindex    H
            0,                      # flags       H
        )
        sprite_nodes.extend(node)

    # --- Write to disk ---
    total = len(header) + len(sprite_nodes) + len(tdata)
    with open(output_path, "wb") as f:
        f.write(header)
        f.write(sprite_nodes)
        # ldata is empty
        f.write(tdata)

    print(f"  Wrote {output_path} ({total} bytes, {num_sprites} sprite(s))")

# ---------------------------------------------------------------------------
# DEF writer
# ---------------------------------------------------------------------------

_DEF_CHARACTER = """\
[Info]
name = "{name}"
displayname = "{name}"
author = "PNG to SFF Converter"
mugenversion = 1.1
localcoord = 320,240

[Files]
sff = {sff}
"""

_DEF_STAGE = """\
[Info]
name = "{name}"
displayname = "{name}"
author = "PNG to SFF Converter"
mugenversion = 1.1
localcoord = 427,240

[BGdef]
spr = {sff}
"""


def write_def(output_name: str, sff_filename: str,
              display_name: str, stage_mode: bool) -> None:
    """Write a MUGEN .def file."""
    def_path = Path(output_name + ".def")
    template = _DEF_STAGE if stage_mode else _DEF_CHARACTER
    content = template.format(name=display_name, sff=sff_filename)
    with open(def_path, "w", encoding="utf-8") as f:
        f.write(content)
    print(f"  Wrote {def_path}")

# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def _parse_axis(value: str):
    """Parse 'X,Y' string into (int, int) for argparse."""
    parts = value.split(",")
    if len(parts) != 2:
        raise argparse.ArgumentTypeError(
            f"Axis must be X,Y (e.g. 0,0 or 160,120), got: {value!r}"
        )
    try:
        return int(parts[0]), int(parts[1])
    except ValueError:
        raise argparse.ArgumentTypeError(
            f"Axis values must be integers, got: {value!r}"
        )


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="png_to_sff.py",
        description=(
            "Convert PNG files to MUGEN SFF v2.1 + DEF format.\n"
            "Sprites are stored as RGBA PNG32 (format code 12), "
            "compatible with MUGEN 1.1+.\n\n"
            "Filename convention: if a PNG is named G_I_anything.png\n"
            "the group (G) and image (I) numbers are parsed automatically."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )

    parser.add_argument(
        "pngs", nargs="+", metavar="PNG_FILE",
        help="PNG file(s) to include as sprites",
    )
    parser.add_argument(
        "-o", "--output", required=True, metavar="NAME",
        help="Output base name — creates NAME.sff and NAME.def",
    )
    parser.add_argument(
        "-g", "--group", type=int, default=0, metavar="N",
        help="Default group number when not encoded in filename (default: 0)",
    )
    parser.add_argument(
        "--axis", type=_parse_axis, default=(0, 0), metavar="X,Y",
        help="Default sprite pivot point (default: 0,0)",
    )
    parser.add_argument(
        "--name", default=None,
        help="Display name written into the DEF file (default: output base name)",
    )
    parser.add_argument(
        "--stage", action="store_true",
        help="Generate a stage-style DEF ([BGdef] spr=) instead of character DEF",
    )

    args = parser.parse_args()

    output_stem  = args.output
    sff_filename = output_stem + ".sff"
    display_name = args.name or Path(output_stem).name
    axisx, axisy = args.axis

    print(f"Loading {len(args.pngs)} file(s)...")
    entries = load_sprites(args.pngs, args.group, axisx, axisy)

    print(f"\nWriting output...")
    write_sff(entries, sff_filename)
    write_def(output_stem, sff_filename, display_name, args.stage)

    print(f"\nDone. {len(entries)} sprite(s) converted.")


if __name__ == "__main__":
    main()
