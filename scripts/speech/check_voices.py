"""Exercise the actual renderer as the worker user without touching the queue."""

import tempfile
import wave
from pathlib import Path

from generate import ENGLISH_VOICES, generate, load_runtime


def check_voices():
    model = load_runtime()
    with tempfile.TemporaryDirectory() as directory:
        for voice in ENGLISH_VOICES:
            output = str(Path(directory) / f"{voice}.wav")
            generate({"voice": voice, "text": "Ready to read.", "output": output}, model)
            with wave.open(output, "rb") as audio:
                if (
                    audio.getnchannels() != 1
                    or audio.getsampwidth() != 2
                    or audio.getframerate() != 24000
                    or not any(audio.readframes(audio.getnframes()))
                ):
                    raise RuntimeError(f"Invalid speech output for {voice}")


if __name__ == "__main__":
    check_voices()
