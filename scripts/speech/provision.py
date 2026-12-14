from hashlib import file_digest
from pathlib import Path
from urllib.request import urlopen
from huggingface_hub import snapshot_download

root = Path("/voice")
assets = [
    (
        "saheedniyi/YarnGPT2", "bf654c72c1abaaa1aae4f1809be7c21708f4effe",
        ["*.json", "*.txt", "model.safetensors"],
        "model.safetensors", "51e8d324b8d24dbdab1b260c881ebc7f54ca626c0359113b7ef2d65bac53bf70",
    ),
    (
        "novateur/WavTokenizer-large-speech-75token", "c5512c1bd34afef082035923e4bae245f3da9e5f",
        ["wavtokenizer_large_speech_320_24k.ckpt"],
        "wavtokenizer_large_speech_320_24k.ckpt", "7450020c154f6aba033cb8651466cb79cb1b1cdd10ea64eaba68e7871cabcc5a",
    ),
    (
        "novateur/WavTokenizer-medium-speech-75token", "8858552e69270816d6aeb37bfcf3b770769d4899",
        ["*.yaml"],
        "wavtokenizer_mediumdata_frame75_3s_nq1_code4096_dim512_kmeans200_attn.yaml",
        "646983fc0888eed6f09a18a93ec917bd7d16bb6f4ff6fb969412f0542241e9fb",
    ),
]
for model, revision, patterns, filename, digest in assets:
    snapshot = Path(snapshot_download(repo_id=model, revision=revision, allow_patterns=patterns,
                                      cache_dir=root/"models/huggingface/hub", max_workers=2))
    with (snapshot/filename).open("rb") as asset:
        if file_digest(asset,"sha256").hexdigest() != digest:
            raise RuntimeError(f"Checksum mismatch for {model}/{filename}")
runtime = "https://raw.githubusercontent.com/saheedniyi02/yarngpt/8bb0eb27d307f4b5903149e24ecc1bd3caa4af2d/"
files = {
    "audiotokenizer.py": "21f9cb7cd6d08773c541a452d82056b5d9c31da72058e1d5056884fed0600742",
    "default_speakers/jude.json": "e5a1016c72889ea62a4aa973d42f1b3302f8ddee2c3a4e89a032c95cc8764d8a",
    "default_speakers/idera.json": "eb410487a7e5268c667bc457d8ba7cd4f6e6f21dc9ec162fac9e11dd3bac4674",
}
for filename, digest in files.items():
    path = root/"yarn-runtime"/filename
    path.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(runtime+filename, timeout=30) as resource:
        path.write_bytes(resource.read())
    with path.open("rb") as asset:
        if file_digest(asset,"sha256").hexdigest() != digest:
            raise RuntimeError(f"Checksum mismatch for {filename}")
