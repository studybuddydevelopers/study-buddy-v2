#!/usr/bin/env python3
"""Generate a WAV from JSON on stdin using a locally installed YarnGPT2."""
import glob
import json
import os
import re
import sys
import tempfile
from pathlib import Path

request = json.load(sys.stdin)
root = Path(os.environ.get('STUDY_BUDDY_VOICE_DIR', Path(__file__).resolve().parents[2] / 'output/nigerian-voices')).resolve()
out = Path(request['output']).resolve()
voice = request['voice']
if voice not in ('jude', 'idera'):
    raise ValueError('Unknown voice')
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

model_path = cached('models--saheedniyi--YarnGPT2/snapshots/*')
config = cached('models--novateur--WavTokenizer-medium-speech-75token/snapshots/*/wavtokenizer_mediumdata_frame75_3s_nq1_code4096_dim512_kmeans200_attn.yaml')
checkpoint = cached('models--novateur--WavTokenizer-large-speech-75token/snapshots/*/wavtokenizer_large_speech_320_24k.ckpt')
audio_tokenizer = AudioTokenizerV2(model_path, checkpoint, config)
device = torch.device('mps' if torch.backends.mps.is_available() else 'cpu')
audio_tokenizer.device = device
audio_tokenizer.wavtokenizer = audio_tokenizer.wavtokenizer.to(device)
model = AutoModelForCausalLM.from_pretrained(model_path, torch_dtype=torch.float32).to(device).eval()
# Short chunks reduce the risk of truncating long answers. Do not omit any words.
words = request['text'].split()
chunks = []
while words:
    end = min(20, len(words))
    for i in range(end - 1, max(4, end - 8), -1):
        if re.search(r'[.!?;:]$', words[i]):
            end = i + 1
            break
    chunks.append(' '.join(words[:end]))
    words = words[end:]
parts = []
torch.manual_seed(42)
for chunk in chunks:
    ids = audio_tokenizer.tokenize_prompt(audio_tokenizer.create_prompt(chunk, lang='english', speaker_name=voice))
    with torch.inference_mode():
        generated = model.generate(input_ids=ids, attention_mask=torch.ones_like(ids), do_sample=True, temperature=0.3, repetition_penalty=1.1, max_new_tokens=1800, pad_token_id=audio_tokenizer.tokenizer.eos_token_id)
        codes = audio_tokenizer.get_codes(generated)
        if not codes or generated.shape[1] - ids.shape[1] >= 1800:
            raise RuntimeError('Could not generate complete audio')
        parts.append(audio_tokenizer.get_audio(codes).detach().cpu().numpy().reshape(-1))
        parts.append(np.zeros(4800, dtype=np.float32))
if not parts:
    raise ValueError('No spoken text')
wavfile.write(str(out), 24000, np.concatenate(parts))
