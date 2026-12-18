# Fuente de los reels (Remotion)
Plantilla dinámica (Dyn.tsx) + scripts para armar un reel: `words.json` (tiempos por palabra de la voz, faster-whisper) + `guion.json` → `python3 beats.py` → `python3 mix.py` (voz.mp3 + musica.mp3) → `npx remotion render index.ts Dyn reel.mp4 --props=props.json`. Fuente Manrope ExtraBold en `public/Manrope.ttf`.
