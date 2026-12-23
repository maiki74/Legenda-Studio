import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "companion" / "engine"))
from render import settings, tile, compose
from captions import PRESETS, validate_cues

text = "Hello, good afternoon! It's Bruno, right?"
style = settings({"preset": "reference"})
assert style["font"] == "Segoe UI Bold"
assert style["entry"] == style["exit"] == "none"
base = tile(text, 1280, 722, style)
first = compose(base, 1280, 722, style, 0.0, 1.0)
middle = compose(base, 1280, 722, style, 0.5, 1.0)
assert first.tobytes() == middle.tobytes(), "Reference captions must remain static."
left, top, right, bottom = middle.getchannel("A").getbbox()
assert 270 < left < 310 and 970 < right < 1010, (left, top, right, bottom)
assert 630 < top < 665 and 685 < bottom < 705, (left, top, right, bottom)
yellow = settings({"preset": "referenceYellow"})
assert yellow["color"] == "#FFE65C"
assert validate_cues([{"start": 0, "end": 1, "text": "Test", "captionColor": "yellow"}], 1)[0]["captionColor"] == "yellow"
for key in PRESETS:
    preset = settings({"preset": key})
    image = compose(tile("Salve", 1280, 720, preset), 1280, 720, preset, 0.5, 1.0)
    assert image.getchannel("A").getbbox(), key
print("Reference caption, position, color and timing checks passed.", (left, top, right, bottom))
