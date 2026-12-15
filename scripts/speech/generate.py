#!/usr/bin/env python3
"""Render a WAV using the private worker's local English speech model."""

import json
import os
import sys
import wave
from contextlib import redirect_stdout
from pathlib import Path

import numpy as np
import onnxruntime as ort
from kokoro_onnx import Kokoro


VOICE_DIR = Path(os.environ.get(
    'STUDY_BUDDY_VOICE_DIR',
    Path(__file__).resolve().parents[2] / 'output/english-voices',
))
ENGLISH_VOICES = {
    'en-GB': ('bf_emma', 'en-gb'),
    'en-US': ('af_heart', 'en-us'),
}


def load_runtime():
    ort.disable_telemetry_events()
    options = ort.SessionOptions()
    model = VOICE_DIR / 'kokoro-v1.0.int8.onnx'
    if not model.is_file():
        # Existing local installations may still have the original model.
        model = VOICE_DIR / 'kokoro-v1.0.onnx'
    options.intra_op_num_threads = 4
    options.inter_op_num_threads = 1
    options.add_session_config_entry('session.intra_op.allow_spinning', '0')
    session = ort.InferenceSession(
        str(model),
        sess_options=options,
        providers=['CPUExecutionProvider'],
    )
    return Kokoro.from_session(session, str(VOICE_DIR / 'voices-v1.0.bin'))


def generate(request, model):
    speaker, language = ENGLISH_VOICES[request['voice']]
    audio, sample_rate = model.create(request['text'], voice=speaker, lang=language)
    if not audio.size or not np.isfinite(audio).all():
        raise ValueError('Speech model did not return valid audio')
    samples = np.rint(np.clip(audio, -1, 1) * 32767).astype('<i2')
    with wave.open(request['output'], 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(samples.tobytes())


def main():
    if '--worker' not in sys.argv:
        generate(json.load(sys.stdin), load_runtime())
        return

    responses = sys.stdout
    with redirect_stdout(sys.stderr):
        model = load_runtime()
        for line in sys.stdin:
            try:
                generate(json.loads(line), model)
            except Exception:
                print('FAILED', file=responses, flush=True)
            else:
                print('READY', file=responses, flush=True)


if __name__ == '__main__':
    main()
