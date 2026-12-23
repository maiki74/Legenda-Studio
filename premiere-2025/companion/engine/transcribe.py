# python · transcribe.py · offline Whisper large-v3 · Windows · faster-whisper
import os
from pathlib import Path
from languages import WHISPER_CODES
from gpu_runtime import configure_cuda

# Model downloads are exclusively performed by setup.ps1 -DownloadModel.
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
MODEL_PATH = Path(__file__).resolve().parent.parent / "models" / "large-v3"


def decode_audio(path, start, duration):
    """Decode only the selected source interval; timestamps become clip-relative."""
    import av
    import numpy as np
    pieces = []
    with av.open(str(path)) as container:
        streams = list(container.streams.audio)
        if not streams:
            raise ValueError("This file has no audio. Select a speech clip.")
        stream = streams[0]
        container.seek(max(0, int(start * av.time_base)), backward=True)
        resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
        for frame in container.decode(stream):
            for audio in resampler.resample(frame):
                if audio.pts is None:
                    raise ValueError("Audio has no timestamps; export the selection as WAV from Premiere.")
                absolute = float(audio.pts * audio.time_base)
                if absolute >= start + duration:
                    break
                data = audio.to_ndarray().reshape(-1)
                left = max(0, round((start - absolute) * 16000))
                right = min(len(data), round((start + duration - absolute) * 16000))
                if right > left:
                    pieces.append((max(0, round((absolute-start)*16000)), data[left:right].copy()))
            else:
                continue
            break
        for audio in resampler.resample(None):
            if audio.pts is not None:
                absolute = float(audio.pts * audio.time_base)
                data = audio.to_ndarray().reshape(-1)
                left = max(0, round((start-absolute)*16000))
                right = min(len(data), round((start+duration-absolute)*16000))
                if right > left:
                    pieces.append((max(0, round((absolute-start)*16000)), data[left:right].copy()))
    if not pieces:
        raise ValueError("Could not decode audio in the selected range.")
    total = round(duration * 16000)
    output = np.zeros(total, dtype=np.float32)
    for offset, data in pieces:
        count = min(len(data), total-offset)
        if count > 0:
            output[offset:offset+count] = data[:count].astype(np.float32) / 32768.0
    return output


class Transcriber:
    def __init__(self):
        self.model = None
        self.device = None

    def load(self, device, progress):
        if not (MODEL_PATH / "model.bin").is_file():
            raise RuntimeError("Whisper large-v3 is not downloaded yet. Run setup.ps1 -Install -DownloadModel.")
        if self.model is not None and device == self.device:
            return
        if device == "cuda":
            configure_cuda()
        from faster_whisper import WhisperModel
        compute = "int8_float16" if device == "cuda" else "int8"
        progress(f"Loading large-v3 on {'GPU' if device == 'cuda' else 'CPU'} ({compute})…", 0.02)
        self.model = WhisperModel(str(MODEL_PATH), device=device, compute_type=compute, local_files_only=True)
        self.device = device

    def run(self, payload, progress):
        path = Path(payload["path"])
        if not path.is_file():
            raise ValueError("Media file not found.")
        start, duration = float(payload.get("sourceIn", 0)), float(payload["duration"])
        if not 0 <= start <= 86400 or not 0.05 <= duration <= 7200:
            raise ValueError("Select a range of up to two hours.")
        language = payload.get("language", "pt")
        if language != "auto" and language not in WHISPER_CODES:
            raise ValueError("Invalid language.")
        device = payload.get("device", "cuda")
        if device not in {"cpu", "cuda"}:
            raise ValueError("Invalid device.")
        self.load(device, progress)
        progress("Reading audio from the selected range…", 0.05)
        audio = decode_audio(path, start, duration)
        segments, info = self.model.transcribe(
            audio, language=None if language == "auto" else language,
            beam_size=5, temperature=0.0, word_timestamps=True,
            condition_on_previous_text=False, vad_filter=True,
            vad_parameters={"min_silence_duration_ms": 450, "speech_pad_ms": 200},
            initial_prompt=str(payload.get("vocabulary", ""))[:1000] or None,
        )
        words = []
        for segment in segments:
            for word in segment.words or []:
                if word.word.strip() and word.end > word.start and word.start < duration:
                    words.append({"text": word.word.strip(), "start": max(0, word.start),
                                  "end": min(duration, word.end), "probability": word.probability})
            progress("Transcribing with Whisper large-v3…", min(0.99, 0.1+0.89*segment.end/duration))
        if not words:
            raise ValueError("No speech detected. Check the clip and language.")
        return {"words": words, "language": info.language, "languageProbability": info.language_probability,
                "engine": "faster-whisper / large-v3", "device": self.model.model.device,
                "computeType": self.model.model.compute_type, "duration": duration}
