# python · translate.py · optional offline translation · Windows · M2M100 + PyTorch
from pathlib import Path
import re
from captions import group_words, number, validate_cues
from languages import TRANSLATION_CODES

MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "m2m100-418M"


def phrase_groups(cues):
    """Translate sentences instead of isolated two/three-word fragments."""
    groups, current = [], []
    for cue in cues:
        if current and (cue["start"]-current[-1]["end"] > 0.6 or cue["end"]-current[0]["start"] > 15):
            groups.append(current)
            current = []
        current.append(cue)
        if re.search(r"[.!?…]$", cue["text"]):
            groups.append(current)
            current = []
    if current:
        groups.append(current)
    return groups


def translated_words(text, start, end):
    # Translation has no acoustic word alignment. Distribute by character weight
    # inside the original phrase, preserving its start/end and external pauses.
    parts = text.split()
    weights = [max(1, len(p)) for p in parts]
    total, offset, result = sum(weights), start, []
    for part, weight in zip(parts, weights):
        next_time = offset + (end-start)*weight/total
        result.append({"text": part, "start": offset, "end": min(end, next_time)})
        offset = next_time
    return result


class Translator:
    def __init__(self):
        self.model = self.tokenizer = None

    def run(self, payload, progress):
        source = payload.get("sourceLanguage", "pt")
        source = {"jw": "jv", "nn": "no"}.get(source, source)
        target = payload.get("targetLanguage", "en")
        if source not in TRANSLATION_CODES or target not in TRANSLATION_CODES:
            raise ValueError("This language pair is not supported by M2M100.")
        if source == target:
            raise ValueError("Choose a target language different from the original.")
        cues = validate_cues(payload["cues"], number(payload["duration"], 0.05, 7200, "Duration"))
        count = int(number(payload.get("wordsPerCaption", 3), 1, 12, "Words per caption"))
        if not (MODEL_PATH / "pytorch_model.bin").is_file():
            raise RuntimeError("Translator is not prepared yet. Run setup.ps1 -InstallTranslation -DownloadTranslationModel.")
        import torch
        from transformers import M2M100ForConditionalGeneration, M2M100Tokenizer
        if self.model is None:
            progress("Loading the local M2M100 translator…", 0.01)
            self.tokenizer = M2M100Tokenizer.from_pretrained(str(MODEL_PATH), local_files_only=True)
            self.model = M2M100ForConditionalGeneration.from_pretrained(str(MODEL_PATH), local_files_only=True, use_safetensors=False)
            self.model.eval()
        self.tokenizer.src_lang = source
        words, pairs = [], []
        groups = phrase_groups(cues)
        for index, group in enumerate(groups):
            original = " ".join(c["text"] for c in group)
            encoded = self.tokenizer(original, return_tensors="pt", truncation=False)
            if encoded["input_ids"].shape[1] > 400:
                raise ValueError("A sentence is too long. Split the text before translating.")
            with torch.inference_mode():
                generated = self.model.generate(**encoded, forced_bos_token_id=self.tokenizer.get_lang_id(target),
                                                num_beams=5, max_new_tokens=512)
            if generated[0, -1].item() != self.tokenizer.eos_token_id:
                raise ValueError("The translator reached its text limit. Split the sentence before retrying.")
            translated = self.tokenizer.batch_decode(generated, skip_special_tokens=True)[0].strip()
            if not translated:
                raise ValueError("The translator returned an empty sentence.")
            start, end = group[0]["start"], group[-1]["end"]
            words.extend(translated_words(translated, start, end))
            pairs.append({"original": original, "translated": translated, "start": start, "end": end})
            progress(f"Translating sentence {index+1}/{len(groups)}…", (index+1)/len(groups))
        return {"words": words, "cues": group_words(words, count), "pairs": pairs,
                "sourceLanguage": source, "targetLanguage": target, "engine": "M2M100 418M",
                "timing": "Translated word timing is estimated within each original sentence."}
