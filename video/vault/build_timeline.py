"""Generate per-scene voiceover and a timeline.json shared by video + audio.

Voice engine: Kokoro-82M (neural TTS) via kokoro-onnx. Set KOKORO_DIR to a folder holding
kokoro-q8.onnx and voices.npz (see README). Falls back to espeak-ng if KOKORO_DIR is unset.
"""
import json, subprocess, os, sys
OUT = sys.argv[1] if len(sys.argv) > 1 else "build"
os.makedirs(f"{OUT}/vo", exist_ok=True)
KOKORO_DIR = os.environ.get("KOKORO_DIR")
VOICE = os.environ.get("VO_VOICE", "am_michael")
SPEED = float(os.environ.get("VO_SPEED", "1.12"))

if KOKORO_DIR:
    from kokoro_onnx import Kokoro
    import soundfile as sf
    _k = Kokoro(f"{KOKORO_DIR}/kokoro-q8.onnx", f"{KOKORO_DIR}/voices.npz")
    def tts(text, wav):
        a, sr = _k.create(text, voice=VOICE, speed=SPEED, lang="en-gb" if VOICE[0] == "b" else "en-us")
        sf.write(wav, a, sr)
else:
    def tts(text, wav):
        subprocess.run(["espeak-ng", "-v", "mb-us2", "-s", "168", "-p", "34", "-w", wav, text], check=True, stderr=subprocess.DEVNULL)

# (tts text, display text)
SCENES = [
 ("The most expensive cars in the world aren't parked on the street. They're hiding right beneath your feet.",
  "The most expensive cars in the world aren't parked on the street. | They are hiding right beneath your feet."),
 ("Welcome to the subterranean super-vaults of the ultra-rich.",
  "Welcome to the subterranean | super-vaults of the ultra-rich."),
 ("When you own a twenty-million-dollar vintage Ferrari, a standard garage simply doesn't cut it. Instead, billionaires are digging deep...",
  "When you own a $20 million vintage Ferrari, | a standard garage simply doesn't cut it. | Instead, billionaires are digging deep..."),
 ("constructing climate-controlled, biometrically secured bunkers, designed exclusively for automotive royalty.",
  "...constructing climate-controlled, biometrically secured bunkers | designed exclusively for automotive royalty."),
 ("Forget driveways. We're talking hydraulic glass elevators that lower cars directly from the living room, into a spotless, gallery-lit cavern.",
  "Forget driveways. | We're talking hydraulic glass elevators | that lower cars directly from the living room | into a spotless, gallery-lit cavern."),
 ("It's a high-tech Batcave for the one percent, complete with rotating turntables, atmospheric purifiers, and private tasting lounges. These are cars that almost never see the sun.",
  "It's a high-tech Batcave for the one percent, | complete with rotating turntables, | atmospheric purifiers, and private tasting lounges. | These are cars that almost never see the sun."),
 ("Out of sight. Out of reach. And strictly invite-only. Because true wealth doesn't need to show off to the world... it builds a private museum, underground.",
  "Out of sight, out of reach, | and strictly invite-only. | Because true wealth doesn't need to show off to the world— | it builds a private museum underground."),
]
LEAD = [0.55, 0.25, 0.45, 0.2, 0.3, 0.3, 0.35]   # silence before VO in each scene
TAIL = [0.35, 0.55, 0.2, 0.35, 0.35, 0.45, 3.2]  # silence after VO (last = end card)

def dur(p):
    return float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",p]))

t, scenes = 0.0, []
for i, (tts_text, disp) in enumerate(SCENES):
    wav = f"{OUT}/vo/s{i+1}.wav"
    tts(tts_text, wav)
    d = dur(wav)
    vo_start = t + LEAD[i]
    chunks = [c.strip() for c in disp.split("|")]
    weights = [len(c) + 8 for c in chunks]
    caps, acc = [], vo_start
    for c, w in zip(chunks, weights):
        cd = d * w / sum(weights)
        caps.append({"text": c, "start": round(acc, 3), "end": round(acc + cd, 3)})
        acc += cd
    length = LEAD[i] + d + TAIL[i]
    scenes.append({"id": i+1, "start": round(t,3), "end": round(t+length,3), "vo": wav, "vo_start": round(vo_start,3), "vo_dur": round(d,3), "captions": caps})
    t += length
json.dump({"fps": 30, "width": 1080, "height": 1920, "duration": round(t,3), "scenes": scenes}, open(f"{OUT}/timeline.json","w"), indent=1)
print("total", round(t,2)); [print(s["id"], s["start"], s["end"]) for s in scenes]
