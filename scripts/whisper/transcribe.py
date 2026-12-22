#!/opt/whisper/bin/python
# Голосове -> текст на нашому сервері (faster-whisper, модель small, int8, CPU). Вивід: JSON {lang, text}
import sys, json, os, subprocess
import numpy as np
from faster_whisper import WhisperModel
# аудіо декодуємо самі через ffmpeg (вбудований PyAV у цій версії несумісний)
raw = subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-i', sys.argv[1], '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
audio = np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0
m = WhisperModel(os.environ.get('WHISPER_MODEL', 'small'), device='cpu', compute_type='int8', cpu_threads=int(os.environ.get('WHISPER_THREADS', '2')),
                 download_root='/opt/whisper/models')
segs, info = m.transcribe(audio, beam_size=3, vad_filter=True)
lang = info.language if info.language in ('uk', 'ru', 'en') else None
if lang is None:  # мова не впевнена - українська за замовчуванням
    segs, info = m.transcribe(audio, beam_size=3, vad_filter=True, language='uk')
print(json.dumps({'lang': info.language, 'text': ' '.join(s.text.strip() for s in segs).strip()}, ensure_ascii=False))
