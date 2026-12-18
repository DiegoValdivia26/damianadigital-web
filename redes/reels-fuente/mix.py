"""voz.mp3 (+ musica.mp3) + efectos -> public/mix.wav, según props.json."""
import json, subprocess
p = json.load(open('props.json')); T = p['T']; G = json.load(open('guion.json'))
sh = lambda c: subprocess.run(c, shell=True, check=True)
sh("ffmpeg -y -loglevel error -f lavfi -i anoisesrc=d=0.35:c=pink:a=0.6 -af \"highpass=f=600,lowpass=f=6000,afade=t=in:d=0.22,afade=t=out:st=0.22:d=0.13,volume=0.22\" -ac 2 -ar 48000 wh.wav")
sh("ffmpeg -y -loglevel error -f lavfi -i \"sine=f=1100:d=0.09\" -af \"afade=t=out:st=0:d=0.09,volume=0.18\" -ac 2 -ar 48000 pop.wav")
ev = [(b['from'] - 0.12, 'wh') for i, b in enumerate(p['beats']) if i > 0] + [(p['outro']['from'] - 0.12, 'wh')]
ev += [(w['t'], 'pop') for b in p['beats'] for w in b['words'] if w['key']]
ins = ' '.join(f'-i {n}.wav' for _, n in ev)
f = ';'.join(f'[{k}:a]adelay={int(max(0,t)*1000)}|{int(max(0,t)*1000)}[e{k}]' for k, (t, _) in enumerate(ev))
f += ';' + ''.join(f'[e{k}]' for k in range(len(ev))) + f'amix=inputs={len(ev)}:normalize=0,apad[s]'
sh(f"ffmpeg -y -loglevel error {ins} -filter_complex \"{f}\" -map [s] -t {T} sfx.wav")
d = int(G['lead'] * 1000)
sh(f"ffmpeg -y -loglevel error -i voz.mp3 -af \"atempo={G['tempo']},adelay={d}|{d},aformat=channel_layouts=stereo,aresample=48000,apad\" -t {T} voice.wav")
sh(f"ffmpeg -y -loglevel error -stream_loop -1 -i musica.mp3 -i voice.wav -i sfx.wav -filter_complex "
   f"\"[0:a]atrim=0:{T},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo,volume=0.16,afade=t=out:st={T-1.5}:d=1.5[m];"
   f"[1:a]asplit=2[vo][sc];[m][sc]sidechaincompress=threshold=0.02:ratio=10:attack=10:release=250[md];"
   f"[vo]highpass=f=80,acompressor=threshold=0.1:ratio=3:attack=5:release=120:makeup=2,equalizer=f=3000:t=q:w=1:g=3,volume=1.6[vb];"
   f"[md][vb][2:a]amix=inputs=3:normalize=0,alimiter=limit=0.9,loudnorm=I=-14:TP=-1.5:LRA=11[out]\" -map [out] -ar 48000 -ac 2 -t {T} public/mix.wav")
print('mix ok', len(ev), 'efectos')
