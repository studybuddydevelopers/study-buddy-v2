#!/usr/bin/env python3
"""Generate a WAV from JSON on stdin using a locally installed YarnGPT2."""
import glob
import json
import os
import re
import sys
import tempfile
from contextlib import redirect_stdout
from pathlib import Path

root = Path(os.environ.get('STUDY_BUDDY_VOICE_DIR', Path(__file__).resolve().parents[2] / 'output/nigerian-voices')).resolve()
# Avoid the repository's coverage directory shadowing the Python package.
os.chdir(tempfile.gettempdir())
project = Path(__file__).resolve().parents[2]
sys.path = [p for p in sys.path if p and Path(p).resolve() != project]
sys.path.insert(0, str(root / 'yarn-runtime'))
os.environ['HF_HOME'] = str(root / 'models/huggingface')
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TOKENIZERS_PARALLELISM'] = 'false'

import numpy as np
import torch
from scipy.io import wavfile
from transformers import AutoModelForCausalLM
from audiotokenizer import AudioTokenizerV2

hub = root / 'models/huggingface/hub'
def cached(pattern):
    paths = glob.glob(str(hub / pattern))
    if not paths:
        raise FileNotFoundError('Required local voice model is not installed')
    return paths[0]

def load_runtime():
    model_path = cached('models--saheedniyi--YarnGPT2/snapshots/*')
    config = cached('models--novateur--WavTokenizer-medium-speech-75token/snapshots/*/wavtokenizer_mediumdata_frame75_3s_nq1_code4096_dim512_kmeans200_attn.yaml')
    checkpoint = cached('models--novateur--WavTokenizer-large-speech-75token/snapshots/*/wavtokenizer_large_speech_320_24k.ckpt')
    tokenizer = AudioTokenizerV2(model_path, checkpoint, config)
    device = torch.device('mps' if torch.backends.mps.is_available() else 'cpu')
    tokenizer.device = device
    tokenizer.wavtokenizer = tokenizer.wavtokenizer.to(device)
    model = AutoModelForCausalLM.from_pretrained(
        model_path, torch_dtype=torch.float32
    ).to(device).eval()
    return tokenizer, model


def generate(request, tokenizer, model):
    voice = request['voice']
    if voice not in ('jude', 'idera'):
        raise ValueError('Unknown voice')

    # Keep sentences together where possible without silently truncating the reply.
    words = request['text'].split()
    parts = []
    torch.manual_seed(42)
    while words:
        end = min(20, len(words))
        for i in range(end - 1, max(4, end - 8), -1):
            if re.search(r'[.!?;:]$', words[i]):
                end = i + 1
                break
        chunk = ' '.join(words[:end])
        words = words[end:]
        ids = tokenizer.tokenize_prompt(tokenizer.create_prompt(chunk, lang='english', speaker_name=voice))
        with torch.inference_mode():
            generated = model.generate(
                input_ids=ids, attention_mask=torch.ones_like(ids), do_sample=True,
                temperature=0.3, repetition_penalty=1.1, max_new_tokens=1800,
                pad_token_id=tokenizer.tokenizer.eos_token_id,
            )
            codes = tokenizer.get_codes(generated)
            if not codes or generated.shape[1] - ids.shape[1] >= 1800:
                raise RuntimeError('Could not generate complete audio')
            parts.append(tokenizer.get_audio(codes).detach().cpu().numpy().reshape(-1))
            parts.append(np.zeros(4800, dtype=np.float32))

    if not parts:
        raise ValueError('No spoken text')
    wavfile.write(request['output'], 24000, np.concatenate(parts))


def main():
    if '--worker' not in sys.argv:
        request = json.load(sys.stdin)
        generate(request, *load_runtime())
        return

    responses = sys.stdout
    with redirect_stdout(sys.stderr):
        runtime = load_runtime()
        for line in sys.stdin:
            try:
                generate(json.loads(line), *runtime)
            except Exception:
                print("FAILED", file=responses, flush=True)
            else:
                print("READY", file=responses, flush=True)


if __name__ == '__main__':
    main()
