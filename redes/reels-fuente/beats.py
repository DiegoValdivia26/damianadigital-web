"""Arma props.json a partir de words.json (whisper) y guion.json.
guion.json: {"tempo":1.06,"lead":0.35,"beats":[[a,b,"texto","fondo",["claves"],"visual"|null,[cue_idx],["labels"]?],...]}"""
import json, sys
W = json.load(open('words.json')); G = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'guion.json'))
TEMPO, LEAD = G['tempo'], G['lead']
wt = lambda i: LEAD + W[i][1] / TEMPO
beats = []
for row in G['beats']:
    a, b, text, bg, keys, vis, cues = row[:7]
    toks = text.split(' '); times = [wt(i) for i in range(a, b + 1)]
    if len(toks) != len(times):
        t0, t1 = times[0], times[-1]; times = [t0 + (t1 - t0) * j / max(1, len(toks) - 1) for j in range(len(toks))]
    bt = dict(text=text, bg=bg, visual=vis, words=[dict(w=w, t=round(t, 3), key=w in keys) for w, t in zip(toks, times)],
              cues=[round(wt(i), 3) for i in cues], start=round(wt(a) - 0.12, 3))
    if len(row) > 7: bt['labels'] = row[7]
    beats.append(bt)
end = LEAD + W[-1][2] / TEMPO + 0.35
for k, bt in enumerate(beats):
    bt['from'] = 0.0 if k == 0 else bt['start']
    bt['to'] = beats[k + 1]['start'] if k + 1 < len(beats) else end
T = round(end + 3.0, 2)
json.dump(dict(T=T, beats=beats, outro={'from': round(end, 3), 'to': T}, audio='mix.wav'), open('props.json', 'w'), ensure_ascii=False)
print(len(beats), 'golpes, T =', T, [round(b['to'] - b['from'], 2) for b in beats])
