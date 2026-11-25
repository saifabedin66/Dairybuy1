from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
IMAGE_DIR = ROOT / "public" / "images"
SOURCE_FILES = [
    *(f"Home-hero-{i}-desk.jpg" for i in range(1, 5)),
    *(f"Home-hero-{i}-mob.png" for i in range(1, 5)),
    "Buffalo_milk.png", "Butter.png", "Canteen_milk.png", "Cheese.png",
    "Cow_milk.png", "Curd.png", "Firni_sweets.png", "Fresh_milk.png",
    "Ghee.png", "Misti_doi.png", "Table_butter.png", "Tok_doi.png",
]

source_total = 0
webp_total = 0
for filename in SOURCE_FILES:
    source = IMAGE_DIR / filename
    if not source.exists():
        raise FileNotFoundError(f"Missing source image: {source}")
    output = source.with_suffix(".webp")
    with Image.open(source) as original:
        image = ImageOps.exif_transpose(original)
        has_alpha = "A" in image.getbands() or "transparency" in image.info
        image = image.convert("RGBA" if has_alpha else "RGB")
        image.save(output, "WEBP", quality=83, method=6)
    before, after = source.stat().st_size, output.stat().st_size
    source_total += before
    webp_total += after
    print(f"{filename} -> {output.name}: {before:,} -> {after:,} bytes")

saving = (1 - webp_total / source_total) * 100 if source_total else 0
print(f"Converted {len(SOURCE_FILES)} images: {source_total:,} -> {webp_total:,} bytes ({saving:.1f}% smaller).")
