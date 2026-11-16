# The Billionaire's Secret Underground Vault — programmatic video

Stylized 9:16 motion-graphics short (1080x1920, 30 fps, ~63 s), generated entirely from code.

Pipeline:
1. `KOKORO_DIR=<model dir> python3 build_timeline.py build` — synthesizes per-scene voiceover with the
   Kokoro-82M neural TTS (voice `am_michael`, override with `VO_VOICE` / `VO_SPEED`) and writes
   `build/timeline.json` (scene + caption timings). Without `KOKORO_DIR` it falls back to espeak-ng.
2. `node render.js build/timeline.json build/video_silent.mp4` — renders `scenes.html` (canvas) frame by frame in headless Chromium via Playwright.
3. `python3 build_audio.py build` — synthesizes score + SFX, ducks music under the VO, writes `build/mix.wav`.
4. Mux: `ffmpeg -i build/video_silent.mp4 -i build/mix.wav -c:v copy -c:a aac -b:a 192k -af loudnorm=I=-14:TP=-1.5 -shortest out/billionaire_vault.mp4`

Requirements: ffmpeg, Python (numpy, scipy, kokoro-onnx, soundfile), Node + Playwright/Chromium.

## Setting up the Kokoro voice (model dir)

```bash
npm pack kokoro-q8-shards kokoro-js          # model weights + 54 voice style files (npm-hosted)
# join shards -> kokoro-q8.onnx  (sha256 fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478)
cat package/kokoro-q8.part{0..5}.bin > $KOKORO_DIR/kokoro-q8.onnx
# pack kokoro-js voices/*.bin (float32, shape 510x1x256) into $KOKORO_DIR/voices.npz keyed by voice name
```
Fonts: Playfair Display (SIL OFL, `fonts/`).
