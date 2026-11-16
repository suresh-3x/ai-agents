# The Billionaire's Secret Underground Vault — programmatic video

Stylized 9:16 motion-graphics short (1080x1920, 30 fps, ~56 s), generated entirely from code.

Pipeline:
1. `python3 build_timeline.py build` — synthesizes per-scene voiceover (espeak-ng + MBROLA `us2`) and writes `build/timeline.json` (scene + caption timings).
2. `node render.js build/timeline.json build/video_silent.mp4` — renders `scenes.html` (canvas) frame by frame in headless Chromium via Playwright.
3. `python3 build_audio.py build` — synthesizes score + SFX, ducks music under the VO, writes `build/mix.wav`.
4. Mux: `ffmpeg -i build/video_silent.mp4 -i build/mix.wav -c:v copy -c:a aac -b:a 192k -af loudnorm=I=-14:TP=-1.5 -shortest out/billionaire_vault.mp4`

Requirements: ffmpeg, espeak-ng, mbrola-us2, Python (numpy, scipy), Node + Playwright/Chromium.
Fonts: Playfair Display (SIL OFL, `fonts/`).
