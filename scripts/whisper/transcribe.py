#!/opt/whisper/bin/python
# Голосове -> текст на нашому сервері (faster-whisper, модель small, int8, CPU). Вивід: JSON {lang, text}
import sys, json, os
from faster_whisper import WhisperModel
m = WhisperModel(os.environ.get('WHISPER_MODEL', 'small'), device='cpu', compute_type='int8', cpu_threads=int(os.environ.get('WHISPER_THREADS', '2')),
                 download_root='/opt/whisper/models')
segs, info = m.transcribe(sys.argv[1], beam_size=3, vad_filter=True)
lang = info.language if info.language in ('uk', 'ru', 'en') else None
if lang is None:  # мова не впевнена - українська за замовчуванням
    segs, info = m.transcribe(sys.argv[1], beam_size=3, vad_filter=True, language='uk')
print(json.dumps({'lang': info.language, 'text': ' '.join(s.text.strip() for s in segs).strip()}, ensure_ascii=False))
