# python · render.py · alpha caption graphics · Windows · Pillow + PyAV
import io
import math
import os
import hashlib
import json
from functools import lru_cache
from concurrent.futures import ThreadPoolExecutor, as_completed
from threading import Lock
from fractions import Fraction
from pathlib import Path
from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont
from captions import PRESETS, ANIMATIONS, animation, display_cues, frame_ranges, number, validate_cues, srt


@lru_cache(maxsize=1)
def fonts():
    """Use installed font names, with no silent substitution at rendering time."""
    result = {}
    roots = [Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts",
             Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/Windows/Fonts"]
    try:
        import winreg
        for hive in [winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER]:
            try:
                with winreg.OpenKey(hive, r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts") as key:
                    for i in range(winreg.QueryInfoKey(key)[1]):
                        name, value, _ = winreg.EnumValue(key, i)
                        file = Path(str(value))
                        if not file.is_absolute():
                            file = next((r / file for r in roots if (r / file).is_file()), file)
                        if file.is_file() and file.suffix.lower() in {".ttf", ".otf", ".ttc"}:
                            result[name.replace(" (TrueType)", "").replace(" (OpenType)", "")] = str(file)
            except OSError:
                pass
    except ImportError:
        for root in roots:
            for file in root.glob("*.ttf"):
                result[file.stem] = str(file)
    return dict(sorted(result.items(), key=lambda x: x[0].casefold()))


def settings(raw):
    preset = raw.get("preset", "pop")
    if preset not in PRESETS:
        raise ValueError("Unknown preset.")
    style = dict(PRESETS[preset])
    style["preset"] = preset
    style.update({k: raw[k] for k in ["color", "stroke", "bloom", "box", "uppercase"] if k in raw})
    ImageColor.getrgb(style["color"])
    style["strokeColor"] = raw.get("strokeColor", "#11121B")
    ImageColor.getrgb(style["strokeColor"])
    style["minDuration"] = number(raw.get("minDuration", 0), 0, 10, "Minimum time on screen")
    style["holdUntilNext"] = bool(raw.get("holdUntilNext", False))
    style["timingMode"] = raw.get("timingMode", "speech")
    if style["timingMode"] not in {"speech", "custom"}:
        raise ValueError("Invalid duration mode.")
    if style["timingMode"] == "speech":
        # Older panels/drafts sent a minimum + hold by default. Never inherit
        # those settings unless the user explicitly chooses custom duration.
        style["minDuration"] = 0
        style["holdUntilNext"] = False
    style["renderMode"] = raw.get("renderMode", "compatible")
    if style["renderMode"] not in {"fast", "compatible"}:
        raise ValueError("Invalid render mode.")
    style["stroke"] = round(number(style["stroke"], 0, 12, "Outline"))
    style["bloom"] = number(style["bloom"], 0, 100, "Bloom")
    style["fontSize"] = number(raw.get("fontSize", style.get("fontSize", 72)), 16, 240, "Font size")
    style["y"] = number(raw.get("y", style.get("y", 80)), 10, 98, "Vertical position") / 100
    style["entry"] = raw.get("entry", style.get("entry", "pop"))
    style["exit"] = raw.get("exit", style.get("exit", "fade"))
    if style["entry"] not in ANIMATIONS or style["exit"] not in ANIMATIONS:
        raise ValueError("Invalid animation.")
    style["animationSeconds"] = number(raw.get("animationMs", 180), 40, 800, "Animation duration") / 1000
    style["popOutIntensity"] = number(raw.get("popOutIntensity", 35), 0, 100, "Pop Out intensity")
    font_name = raw.get("font", style.get("font", "Arial Bold"))
    available = fonts()
    if font_name not in available:
        raise ValueError(f"Font not installed: {font_name}. Choose a font from the list.")
    style["fontPath"] = available[font_name]
    style["font"] = font_name
    return style


def tile(text, width, height, style):
    """Draw a cropped, straight-alpha tile. Font sizes scale with frame height."""
    if style["uppercase"]:
        text = text.upper()
    elif style.get("preset") in {"tiktok", "threeD"}:
        text = text.lower()
    size = max(12, round(style["fontSize"] * height / 1080))
    # Keep text + overshoot + glow inside safe horizontal margins.
    max_width = int(width * 0.78)
    stroke = max(0, round(style["stroke"] * height / 1080))
    for _ in range(100):
        font = ImageFont.truetype(style["fontPath"], size)
        measure = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
        lines, line = [], ""
        for word in text.split():
            candidate = (line + " " + word).strip()
            if line and measure.textlength(candidate, font=font) > max_width:
                lines.append(line)
                line = word
            else:
                line = candidate
        if line:
            lines.append(line)
        widest = max(measure.textlength(x, font=font) for x in lines)
        if (len(lines) <= 2 and widest <= max_width) or size <= 12:
            break
        size = max(12, size-2)
    if len(lines) > 2 or widest > max_width:
        raise ValueError("Text is too long. Split the caption into shorter captions.")
    leading = round(size * 0.18)
    body = "\n".join(lines)
    bounds = measure.multiline_textbbox((0, 0), body, font=font, stroke_width=stroke, spacing=leading, align="center")
    pad = max(12, round(size * 0.55))
    image = Image.new("RGBA", (math.ceil(bounds[2]-bounds[0])+2*pad, math.ceil(bounds[3]-bounds[1])+2*pad))
    if style["box"]:
        ImageDraw.Draw(image).rounded_rectangle((pad//2, pad//2, image.width-pad//2, image.height-pad//2),
                                                radius=round(size*0.18), fill=(10, 12, 20, 220))
    text_layer = Image.new("RGBA", image.size)
    draw = ImageDraw.Draw(text_layer)
    if style.get("preset") == "threeD":
        depth = max(2, round(size*0.12))
        for offset in range(depth, 0, -1):
            ImageDraw.Draw(image).multiline_text(
                (pad-bounds[0], pad-bounds[1]+offset), body, font=font, fill="#101012",
                stroke_width=stroke, stroke_fill="#101012", spacing=leading, align="center")
    if style.get("preset") in {"reference", "referenceYellow"}:
        mask = Image.new("L", image.size)
        ImageDraw.Draw(mask).multiline_text(
            (pad-bounds[0], pad-bounds[1]+round(size*0.10)), body, font=font,
            fill=210, stroke_width=stroke+1, stroke_fill=210, spacing=leading, align="center")
        mask = mask.filter(ImageFilter.GaussianBlur(max(1, size*0.085)))
        shadow = Image.new("RGBA", image.size, (0, 0, 0, 0))
        shadow.putalpha(mask)
        image.alpha_composite(shadow)
    draw.multiline_text((pad-bounds[0], pad-bounds[1]), body, font=font, fill=style["color"],
                        stroke_width=stroke, stroke_fill=style["strokeColor"], spacing=leading, align="center")
    # Bloom is a blurred emissive mask with independent intensity.
    if style["bloom"] > 0:
        glow = Image.new("RGBA", image.size, ImageColor.getrgb(style["color"]) + (0,))
        mask = Image.new("L", image.size)
        ImageDraw.Draw(mask).multiline_text((pad-bounds[0], pad-bounds[1]), body, font=font,
                                           fill=255, spacing=leading, align="center")
        mask = mask.filter(ImageFilter.GaussianBlur(max(2, size * 0.12)))
        strength = style["bloom"] / 100
        glow.putalpha(mask.point(lambda a: round(a * strength)))
        image.alpha_composite(glow)
    image.alpha_composite(text_layer)
    image.info["captionPad"] = pad
    return image


def compose(base, width, height, style, t, duration):
    scale, alpha, dy = animation(t, duration, style["entry"], style["exit"], style["animationSeconds"], style["popOutIntensity"])
    resized = base.resize((max(1, round(base.width*scale)), max(1, round(base.height*scale))), Image.Resampling.LANCZOS)
    if alpha < 1:
        resized.putalpha(resized.getchannel("A").point(lambda a: round(a * alpha)))
    output = Image.new("RGBA", (width, height))
    x = round((width-resized.width)/2)
    if style.get("preset") in {"reference", "referenceYellow"}:
        y = round(height*style["y"]-resized.height+base.info.get("captionPad", 0)*scale +
                  dy*style["fontSize"]*height/1080)
    else:
        y = round(height*style["y"]-resized.height/2 + dy*style["fontSize"]*height/1080)
    output.alpha_composite(resized, (x, y))
    return output


def preview(payload):
    import base64
    style = settings(payload.get("style", {}))
    width = int(number(payload.get("width", 960), 240, 4096, "Width"))
    height = int(number(payload.get("height", 540), 240, 4096, "Height"))
    text = str(payload.get("text", "Your caption appears here"))[:400].strip()
    if not text:
        raise ValueError("Enter a caption for the preview.")
    base = tile(text, width, height, style)
    # Middle of caption is a stable, legible preview; actual export is animated.
    frame = compose(base, width, height, style, 0.5, 1.0)
    output = io.BytesIO()
    frame.save(output, format="PNG")
    return {"image": "data:image/png;base64," + base64.b64encode(output.getvalue()).decode("ascii")}


def render(payload, folder, progress):
    import av
    import numpy as np
    width = int(number(payload["width"], 240, 4096, "Width"))
    height = int(number(payload["height"], 240, 4096, "Height"))
    if width % 2 or height % 2:
        raise ValueError("ProRes requires even image dimensions.")
    fps = Fraction(str(number(payload["fps"], 10, 120, "FPS"))).limit_denominator(1001)
    duration = number(payload["duration"], 0.05, 7200, "Duration")
    cues = validate_cues(payload["cues"], duration)
    style = settings(payload.get("style", {}))
    cues = display_cues(cues, duration, style["minDuration"], style["holdUntilNext"])
    ranges = frame_ranges(cues, float(fps))
    offset = round(number(payload.get("offsetMs", 0), -10000, 10000, "Timing offset")*float(fps)/1000) / float(fps)
    total_frames = sum(end-start for start, end in ranges)
    progress("Preparing graphics…", 0)
    fast = style["renderMode"] == "fast"
    manifest = {"format": "QuickTime Animation / straight alpha" if fast else "ProRes 4444 / straight alpha", "width": width, "height": height,
                "fps": float(fps), "timingOffsetSeconds": offset, "clips": [], "cacheHits": 0}
    cache = folder.parent / "render-cache"
    cache.mkdir(exist_ok=True)
    complete = 0
    done = [0] * len(cues)
    progress_lock = Lock()
    def report(index, frames, message):
        nonlocal complete
        with progress_lock:
            complete += frames-done[index]
            done[index] = frames
            progress(message, complete/total_frames)

    def render_one(index):
        cue = cues[index]
        start, end = ranges[index]
        frame_count = end-start
        cue_style = dict(style)
        if cue.get("captionColor") and style.get("preset") in {"reference", "referenceYellow"}:
            cue_style["color"] = "#FFFFFF" if cue["captionColor"] == "white" else "#FFE65C"
        signature = {"renderer": 4, "text": cue["text"], "width": width, "height": height,
                     "fps": str(fps), "frames": frame_count,
                     "style": {k:v for k,v in cue_style.items() if k not in {"minDuration", "holdUntilNext"}},
                     "fontMtime": Path(style["fontPath"]).stat().st_mtime_ns}
        digest = hashlib.sha256(json.dumps(signature, sort_keys=True).encode("utf-8")).hexdigest()
        target = cache / (digest+".mov")
        clip_info = {"path": str(target), "start": start/float(fps), "end": end/float(fps), "text": cue["text"]}
        if target.is_file() and target.stat().st_size > 0:
            report(index, frame_count, f"Reusing caption {index+1}/{len(cues)}…")
            return clip_info, True
        base = tile(cue["text"], width, height, cue_style)
        temporary = folder / f"legenda-{index+1:04d}.partial.mov"
        with av.open(str(temporary), mode="w", format="mov") as container:
            stream = container.add_stream("qtrle" if fast else "prores_ks", rate=fps)
            stream.width, stream.height = width, height
            stream.pix_fmt = "argb" if fast else "yuva444p10le"
            if not fast:
                stream.options = {"profile": "4", "alpha_bits": "16"}
            stable_frame = None
            stable_span = min(style["animationSeconds"], frame_count/float(fps)/4)
            for frame_index in range(frame_count):
                t = frame_index/float(fps)
                clip_duration = frame_count/float(fps)
                stationary = ((style["entry"] == "none" or t >= stable_span) and
                              (style["exit"] == "none" or clip_duration-t >= stable_span))
                if stationary and stable_frame is not None:
                    video_frame = stable_frame
                else:
                    image = compose(base, width, height, cue_style, t, clip_duration)
                    video_frame = av.VideoFrame.from_ndarray(np.asarray(image), format="rgba")
                    if stationary:
                        stable_frame = video_frame
                video_frame.pts = frame_index
                video_frame.time_base = Fraction(fps.denominator, fps.numerator)
                for packet in stream.encode(video_frame):
                    container.mux(packet)
                if frame_index % 10 == 0:
                    report(index, frame_index+1, f"Rendering caption {index+1}/{len(cues)}…")
            for packet in stream.encode():
                container.mux(packet)
        temporary.replace(target)
        report(index, frame_count, f"Caption {index+1}/{len(cues)} ready…")
        return clip_info, False

    # Bound memory/CPU use while encoding independent blocks concurrently.
    workers = min(3, max(1, (os.cpu_count() or 2)//2), len(cues))
    rendered = [None] * len(cues)
    with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="legenda-render") as pool:
        pending = {pool.submit(render_one, index): index for index in range(len(cues))}
        for future in as_completed(pending):
            clip, cached = future.result()
            rendered[pending[future]] = clip
            manifest["cacheHits"] += int(cached)
    manifest["clips"] = rendered
    retimed = [{**c, "start": max(0, c["start"]+offset), "end": c["end"]+offset} for c in cues if c["end"]+offset > 0]
    (folder / "captions.srt").write_text(srt(retimed), encoding="utf-8-sig")
    return manifest
