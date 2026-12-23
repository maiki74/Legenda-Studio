# python · captions.py · caption timing and animation · Windows · Python 3.10+
import math
import re

REFERENCE = {"font": "Segoe UI Bold", "fontSize": 55, "strokeColor": "#080A0F", "y": 95.6,
             "entry": "none", "exit": "none", "stroke": 5, "bloom": 0, "box": False, "uppercase": False}
STUDIO = {"font": "Arial Black", "fontSize": 72, "strokeColor": "#101012", "y": 80,
          "entry": "none", "exit": "none", "stroke": 5, "bloom": 0, "box": False, "uppercase": True}
PRESETS = {
    "pop": {**STUDIO, "preset": "pop", "label": "Hormozi", "color": "#FFE65C"},
    "clean": {**STUDIO, "preset": "clean", "label": "Impacto", "font": "Impact", "color": "#FFFFFF"},
    "neon": {**STUDIO, "preset": "neon", "label": "Gamer", "font": "Impact", "color": "#35E8FF"},
    "podcast": {**STUDIO, "preset": "podcast", "label": "Hype", "color": "#FFFFFF", "stroke": 4},
    "box": {**STUDIO, "preset": "box", "label": "Caixa", "font": "Segoe UI Bold", "color": "#FFFFFF", "stroke": 0, "box": True, "uppercase": False},
    "pink": {**STUDIO, "preset": "pink", "label": "Rosa", "font": "Segoe UI Bold", "color": "#FF8FCD", "bloom": 30},
    "beast": {**STUDIO, "preset": "beast", "label": "Beast", "font": "Arial Bold Italic", "color": "#FFE65C", "stroke": 6},
    "italic": {**STUDIO, "preset": "italic", "label": "Itálico", "font": "Segoe UI Bold Italic", "color": "#FFFFFF"},
    "tiktok": {**STUDIO, "preset": "tiktok", "label": "TikTok", "font": "Segoe UI Bold", "color": "#FFFFFF", "stroke": 0, "uppercase": False},
    "threeD": {**STUDIO, "preset": "threeD", "label": "3D", "color": "#FFE65C", "uppercase": False},
    "reference": {**REFERENCE, "preset": "reference", "label": "Video reference · white", "color": "#FFFFFF"},
    "referenceYellow": {**REFERENCE, "preset": "referenceYellow", "label": "Video reference · yellow", "color": "#FFE65C"},
}
ANIMATIONS = {"pop", "fade", "slide", "none"}


def number(value, minimum, maximum, name):
    value = float(value)
    if not math.isfinite(value) or not minimum <= value <= maximum:
        raise ValueError(f"{name}: value outside the range {minimum} to {maximum}.")
    return value


def group_words(words, count=3, pause=0.5, punctuation=True):
    """Maximum count; never bridge a long silence or overlap the next cue."""
    count = int(number(count, 1, 12, "Words per caption"))
    clean = []
    for word in words:
        start = number(word["start"], 0, 86400, "Start")
        end = number(word["end"], start, 86400, "End")
        text = str(word["text"]).strip()
        if text:
            if clean and start < clean[-1]["start"]:
                raise ValueError("Words must be in chronological order.")
            # Decoder tokens occasionally contain two lexical words. Split so
            # the user-selected maximum remains a genuine word count.
            pieces = text.split()
            for i, piece in enumerate(pieces):
                clean.append({"text": piece, "start": start + (end-start)*i/len(pieces),
                              "end": start + (end-start)*(i+1)/len(pieces)})
    groups, current = [], []
    for word in clean:
        if current and (len(current) >= count or word["start"] - current[-1]["end"] > pause):
            groups.append(current)
            current = []
        current.append(word)
        if punctuation and re.search(r"[.!?…]$", word["text"]):
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    cues = []
    for i, group in enumerate(groups):
        end = max(group[-1]["end"], group[0]["start"] + 0.08)
        if i+1 < len(groups):
            end = min(end, groups[i+1][0]["start"])
        if end <= group[0]["start"]:
            continue
        cues.append({"start": group[0]["start"], "end": end,
                     "text": " ".join(w["text"] for w in group), "words": group})
    return cues


def validate_cues(cues, duration):
    if not isinstance(cues, list) or not 1 <= len(cues) <= 5000:
        raise ValueError("There must be 1 to 5000 captions.")
    previous = 0
    output = []
    for cue in cues:
        start = number(cue["start"], 0, duration, "Caption start")
        end = number(cue["end"], start + 0.001, duration + 0.05, "Caption end")
        if start < previous - 0.00001:
            raise ValueError("Captions overlap. Correct their timing before rendering.")
        text = str(cue["text"]).strip()
        if not text or len(text) > 400:
            raise ValueError("Each caption must contain 1 to 400 characters.")
        color = cue.get("captionColor")
        if color not in (None, "white", "yellow"):
            raise ValueError("Invalid caption color.")
        output.append({"start": start, "end": end, "text": text, "captionColor": color})
        previous = end
    return output


def animation(t, duration, entry="pop", exit="fade", seconds=0.18, pop_out_intensity=35):
    """Returns (scale, alpha, vertical offset in font-size units)."""
    if entry not in ANIMATIONS or exit not in ANIMATIONS:
        raise ValueError("Unknown animation.")
    # Reserve at least half the block for fully visible text, even in fast speech.
    span = min(max(seconds, 0.01), duration / 4)
    a = max(0, min(1, t / span))
    b = max(0, min(1, (duration - t) / span))
    scale, alpha, y = 1.0, 1.0, 0.0
    if entry == "pop":
        # Back-out easing: small -> overshoot -> settle.
        c = 1.70158
        eased = 1 + (c+1)*(a-1)**3 + c*(a-1)**2
        scale *= 0.55 + 0.45*eased
        alpha *= min(1, a*3)
    elif entry == "fade":
        alpha *= a
    elif entry == "slide":
        y += 0.65*(1-a)**3
        alpha *= a
    if exit == "pop":
        strength = min(0.95, number(pop_out_intensity, 0, 100, "Pop Out intensity") / 100)
        scale *= 1-strength*(1-b*b)
        alpha *= b
    elif exit == "fade":
        alpha *= b
    elif exit == "slide":
        y -= 0.65*(1-b)**3
        alpha *= b
    return scale, alpha, y


def display_cues(cues, duration, minimum=0, hold=False):
    """Extend dwell into available gaps without shifting speech or overlapping."""
    minimum = number(minimum, 0, 10, "Minimum time on screen")
    output = []
    for index, cue in enumerate(cues):
        limit = cues[index+1]["start"] if index+1 < len(cues) else duration
        end = limit if hold and index+1 < len(cues) else max(cue["end"], cue["start"]+minimum)
        output.append({**cue, "end": max(cue["end"], min(end, limit))})
    return output


def frame_ranges(cues, fps):
    """Quantize once so rendered clips can never overlap on the timeline."""
    previous = 0
    result = []
    for cue in cues:
        start = max(previous, round(cue["start"] * fps))
        end = max(start + 1, round(cue["end"] * fps))
        result.append((start, end))
        previous = end
    return result


def srt(cues):
    def stamp(seconds):
        ms = round(seconds * 1000)
        return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"
    return "\n\n".join(f"{i+1}\n{stamp(c['start'])} --> {stamp(c['end'])}\n{c['text']}"
                         for i, c in enumerate(cues)) + "\n"
