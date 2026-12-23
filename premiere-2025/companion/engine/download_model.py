# python · download_model.py · explicit model download · Windows · huggingface-hub
import os
import sys
from pathlib import Path
os.environ.pop("HF_HUB_OFFLINE", None)
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
from huggingface_hub import snapshot_download

translation = "--translation" in sys.argv
destination = Path(__file__).resolve().parent.parent / "models" / ("m2m100-418M" if translation else "large-v3")
repo = "facebook/m2m100_418M" if translation else "Systran/faster-whisper-large-v3"
patterns = (["config.json", "pytorch_model.bin", "sentencepiece.bpe.model", "vocab.json", "tokenizer_config.json", "special_tokens_map.json", "generation_config.json"]
            if translation else ["config.json", "model.bin", "preprocessor_config.json", "tokenizer.json", "vocabulary.json", "vocabulary.txt"])
print(f"Downloading {repo} ({'approximately 2 GB' if translation else 'approximately 3 GB'}).", flush=True)
snapshot_download(repo, local_dir=destination, allow_patterns=patterns)
print(f"Model saved to {destination}", flush=True)
