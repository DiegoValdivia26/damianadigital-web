import React from 'react';
import {AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing, random} from 'remotion';

const C = {monte: '#12231C', flor: '#C9961A', florc: '#F0BE3C', niebla: '#F3F4F1', salvia: '#C9D3C5', arena: '#E9DFCC', ocre: '#8A6410'};
const fontFace = `@font-face{font-family:Manrope;src:url(${staticFile('Manrope.ttf')});font-weight:200 800}`;
type Word = {w: string; t: number; key: boolean};
type Beat = {text: string; bg: 'monte' | 'flor' | 'niebla'; visual: string | null; words: Word[]; cues: number[]; from: number; to: number; labels?: string[]};
export type DynProps = {T: number; beats: Beat[]; outro: {from: number; to: number}; audio?: string};

const PAL = {
  monte: {bg: C.monte, fg: C.niebla, keyBg: C.florc, keyFg: C.monte},
  flor: {bg: C.florc, fg: C.monte, keyBg: C.monte, keyFg: C.florc},
  niebla: {bg: C.niebla, fg: C.monte, keyBg: C.florc, keyFg: C.monte},
};
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const useSec = () => {const f = useCurrentFrame(); const {fps} = useVideoConfig(); return f / fps;};
const sp = (t: number, fps: number, cfg = {damping: 11, mass: 0.6, stiffness: 140}) => spring({frame: Math.max(0, t * fps), fps, config: cfg});

const Molino: React.FC<{size: number; spin?: number; petal?: string; rest?: string; style?: React.CSSProperties}> = ({size, spin = 0, petal = C.florc, rest = C.niebla, style}) => (
  <svg width={size} height={size} viewBox="0 0 64 64" style={{transform: `rotate(${spin}deg)`, ...style}}>
    {[-90, -18, 54, 126, 198].map((d, i) => {const r = (d * Math.PI) / 180; const x = 32 + 26 * Math.cos(r), y = 32 + 26 * Math.sin(r);
      return <path key={i} d={`M32 32 L${x.toFixed(3)} ${y.toFixed(3)} A13 13 0 0 0 32 32 Z`} fill={i === 0 ? petal : rest} />;})}
  </svg>
);

// ---------- texto cinético ----------
const sizeFor = (n: number, longest: number) => {
  let s = n <= 1 ? 320 : n <= 2 ? 240 : n <= 4 ? 185 : n <= 6 ? 150 : n <= 8 ? 132 : 116;
  if (longest * s * 0.64 > 860) s = Math.floor(860 / (longest * 0.64));
  return s;
};
const Kinetic: React.FC<{beat: Beat; seed: number}> = ({beat, seed}) => {
  const t = useSec(); const {fps} = useVideoConfig(); const P = PAL[beat.bg];
  const n = beat.words.length; const longest = Math.max(...beat.words.map((w) => w.w.length));
  const fs = sizeFor(n, longest);
  const align = random(`al${seed}`) > 0.5 || n <= 2 ? 'left' : 'left';
  return (
    <div style={{fontWeight: 800, fontSize: fs, lineHeight: 0.98, letterSpacing: '-0.045em', color: P.fg, textAlign: align as any, display: 'flex', flexWrap: 'wrap', columnGap: fs * 0.22, rowGap: fs * 0.06}}>
      {beat.words.map((w, k) => {
        const lt = t - (w.t - beat.from) + 0.06;            // aparece justo cuando se dice
        const q = sp(lt, fps);
        const rot = (random(`r${seed}-${k}`) - 0.5) * 10 * (1 - q);
        const dy = (1 - q) * (random(`y${seed}-${k}`) > 0.5 ? 70 : -70);
        const kq = w.key ? sp(lt - 0.05, fps, {damping: 14, mass: 0.5, stiffness: 160}) : 0;
        return (
          <span key={k} style={{position: 'relative', display: 'inline-block', opacity: Math.min(1, q * 1.4), transform: `translateY(${dy}px) scale(${0.55 + 0.45 * q}) rotate(${rot}deg)`, transformOrigin: '50% 80%'}}>
            {w.key && <span style={{position: 'absolute', left: -fs * 0.08, right: -fs * 0.08, top: fs * 0.08, bottom: -fs * 0.02, background: P.keyBg, borderRadius: fs * 0.08,
              transform: `scaleX(${kq}) rotate(${-2 + random(`k${seed}-${k}`) * 3}deg)`, transformOrigin: 'left center', zIndex: 0}} />}
            <span style={{position: 'relative', zIndex: 1, color: w.key && kq > 0.4 ? P.keyFg : undefined}}>{w.w}</span>
          </span>
        );
      })}
    </div>
  );
};

// ---------- visuales ----------
const Pill: React.FC<{children: React.ReactNode; at: number; bg: string; fg: string; rot?: number; size?: number}> = ({children, at, bg, fg, rot = 0, size = 64}) => {
  const t = useSec(); const {fps} = useVideoConfig(); const q = sp(t - at, fps, {damping: 9, mass: 0.6, stiffness: 170});
  return <div style={{display: 'inline-block', padding: `${size * 0.3}px ${size * 0.55}px`, borderRadius: 999, background: bg, color: fg, fontWeight: 800, fontSize: size, letterSpacing: '-0.02em',
    transform: `scale(${q}) rotate(${rot * q}deg)`, opacity: Math.min(1, q * 2)}}>{children}</div>;
};

const Visual: React.FC<{beat: Beat}> = ({beat}) => {
  const t = useSec(); const {fps} = useVideoConfig(); const P = PAL[beat.bg];
  const cue = (i: number) => (beat.cues[i] ?? beat.from + 0.4) - beat.from;
  switch (beat.visual) {
    case 'chips3':
      return <div style={{display: 'flex', gap: 24, flexWrap: 'wrap', marginTop: 70}}>
        {(beat.labels ?? ['Fotos', 'Videos', 'Audios']).map((s, i) => <Pill key={s} at={cue(i)} bg={i === 1 ? C.florc : C.niebla} fg={C.monte} rot={[-6, 4, -3][i]}>{s}</Pill>)}
      </div>;
    case 'card': {
      const q = sp(t - 0.05, fps, {damping: 13, mass: 0.8, stiffness: 120});
      const st = sp(t - cue(0), fps, {damping: 8, mass: 0.5, stiffness: 220});
      return <div style={{position: 'relative', height: 640, marginTop: 50}}>
        <div style={{position: 'absolute', left: 170, width: 520, height: 600, borderRadius: 30, overflow: 'hidden', background: `linear-gradient(165deg,${C.arena},${C.salvia} 55%,#8fa597)`,
          transform: `translateY(${(1 - q) * 500}px) rotate(${4 - 8 * (1 - q)}deg)`, boxShadow: '0 40px 90px rgba(0,0,0,.4)'}}>
          <div style={{position: 'absolute', width: 230, height: 230, borderRadius: '50%', background: C.florc, left: 60, top: 80 + Math.sin(t * 2) * 10}} />
          <div style={{position: 'absolute', left: -90, right: -90, bottom: -150, height: 340, borderRadius: '50%', background: '#2c4a3c'}} />
          <div style={{position: 'absolute', left: 200, right: -220, bottom: -190, height: 340, borderRadius: '50%', background: C.monte}} />
        </div>
        <div style={{position: 'absolute', left: 60, top: 260, transform: `scale(${2.6 - 1.6 * st}) rotate(${-10 * st}deg)`, opacity: st > 0.02 ? 1 : 0}}>
          <div style={{padding: '22px 36px', borderRadius: 18, background: C.florc, color: C.monte, fontWeight: 800, fontSize: 52, boxShadow: '0 16px 40px rgba(0,0,0,.35)'}}>{beat.labels?.[0] ?? 'Sin etiqueta de IA'}</div>
        </div>
      </div>;
    }
    case 'strike':
      return <div style={{display: 'flex', flexDirection: 'column', gap: 26, marginTop: 70, alignItems: 'flex-start'}}>
        {(beat.labels ?? ['Explorar', 'Reels', 'Sugeridos']).map((s, i) => {const a = cue(i); const q = sp(t - (a - 0.5), fps); const x = interpolate(t, [a, a + 0.25], [0, 1], {...clamp, easing: Easing.out(Easing.quad)});
          return <div key={s} style={{position: 'relative', fontWeight: 800, fontSize: 96, letterSpacing: '-0.04em', color: x > 0.5 ? 'rgba(243,244,241,.35)' : C.niebla, transform: `translateX(${(1 - q) * -300}px)`, opacity: Math.min(1, q * 1.5)}}>
            {s}<div style={{position: 'absolute', left: -12, right: -12, top: '54%', height: 14, borderRadius: 7, background: C.florc, transform: `scaleX(${x}) rotate(-3deg)`, transformOrigin: 'left'}} /></div>;})}
      </div>;
    case 'chart': {
      const d = interpolate(t, [0.1, Math.max(0.6, cue(0))], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
      const path = 'M0 360 C 120 340, 200 250, 330 200 S 520 120, 600 110 L 900 110';
      return <svg width={900} height={420} style={{marginTop: 80, overflow: 'visible'}}>
        <path d={path} fill="none" stroke={C.monte} strokeWidth={22} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - d} />
        <circle cx={interpolate(d, [0, 0.62, 1], [0, 600, 900])} cy={interpolate(d, [0, 0.62, 1], [360, 110, 110])} r={26} fill={C.flor} />
      </svg>;
    }
    case 'sticker': {
      const st = sp(t - (cue(0) - 0.15), fps, {damping: 7, mass: 0.6, stiffness: 240});
      return <div style={{marginTop: 90, transform: `scale(${3 - 2 * st}) rotate(${-8 * st}deg)`, transformOrigin: 'left center', opacity: st > 0.02 ? 1 : 0}}>
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 22, padding: '30px 46px', borderRadius: 22, background: C.monte, color: C.florc, fontWeight: 800, fontSize: 70}}>
          <span style={{fontSize: 80}}>✓</span>{beat.labels?.[0] ?? 'Etiqueta de IA'}</div>
      </div>;
    }
    case 'grid':
      return <div style={{display: 'grid', gridTemplateColumns: 'repeat(3,260px)', gap: 14, marginTop: 70}}>
        {Array.from({length: 9}).map((_, k) => {const q = sp(t - 0.1 - k * 0.04, fps); const g = interpolate(t, [cue(0) + k * 0.07, cue(0) + k * 0.07 + 0.35], [0, 1], clamp);
          return <div key={k} style={{height: 260, borderRadius: 16, background: `linear-gradient(160deg,${C.arena},#8fa597)`, transform: `scale(${q * (1 - g * 0.12)}) rotate(${g * (k % 2 ? 4 : -4)}deg)`, filter: `grayscale(${g}) brightness(${1 - g * 0.55})`}} />;})}
      </div>;
    case 'check': {
      const d = interpolate(t, [cue(0) - 0.1, cue(0) + 0.35], [0, 1], {...clamp, easing: Easing.out(Easing.cubic)});
      const q = sp(t - (cue(0) - 0.2), fps);
      return <svg width={260} height={260} viewBox="0 0 100 100" style={{marginTop: 70, transform: `scale(${q})`}}>
        <circle cx={50} cy={50} r={46} fill={C.florc} />
        <path d="M28 52 L44 67 L73 36" fill="none" stroke={C.monte} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - d} />
      </svg>;
    }
    case 'phone': {
      const q = sp(t - 0.05, fps, {damping: 14, mass: 0.8, stiffness: 120});
      const on = interpolate(t, [cue(0), cue(0) + 0.25], [0, 1], {...clamp, easing: Easing.out(Easing.back(2))});
      return <div style={{marginTop: 60, marginLeft: 210, width: 420, height: 560, borderRadius: 60, border: `14px solid ${C.niebla}`, background: '#0c1813', padding: '70px 34px', transform: `translateY(${(1 - q) * 600}px) rotate(${-4 + 4 * q}deg)`}}>
        <div style={{color: C.salvia, fontSize: 30, fontWeight: 700}}>{beat.labels?.[0] ?? 'Configuración avanzada'}</div>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 50, color: C.niebla, fontSize: 38, fontWeight: 800}}>{beat.labels?.[1] ?? 'Etiqueta de IA'}
          <div style={{width: 110, height: 62, borderRadius: 31, background: interpolate(on, [0, 1], [0, 1]) > 0.5 ? C.florc : '#3a4a42', position: 'relative'}}>
            <div style={{position: 'absolute', top: 6, left: 6 + on * 48, width: 50, height: 50, borderRadius: 25, background: C.niebla}} /></div>
        </div>
      </div>;
    }
    case 'spark': {
      const q = sp(t - 0.9, fps, {damping: 8, mass: 0.5, stiffness: 160});
      return <div style={{position: 'absolute', right: 90, top: 330, fontSize: 200, color: C.florc, transform: `scale(${q}) rotate(${t * 40}deg)`}}>✦</div>;
    }
    case 'num1': case 'num2': case 'num3': {
      const q = sp(t, fps, {damping: 12, mass: 0.7, stiffness: 120});
      return <div style={{position: 'absolute', right: 40, top: 250, fontWeight: 800, fontSize: 520, lineHeight: 1, letterSpacing: '-0.06em', color: P.fg, opacity: 0.1, transform: `translateX(${(1 - q) * 300}px)`}}>{beat.visual === 'num1' ? '01' : beat.visual === 'num2' ? '02' : '03'}</div>;
    }
    case 'chat': {
      // burbuja de mensaje que entra y luego muestra un reloj de "programado"
      const q = sp(t - 0.05, fps, {damping: 13, mass: 0.7, stiffness: 130});
      const k = sp(t - cue(0), fps, {damping: 8, mass: 0.5, stiffness: 220});
      const L = beat.labels ?? ['¡Hola! Te recuerdo tu cita de mañana', 'Programado · mañana 9:00'];
      return <div style={{marginTop: 80, marginLeft: 120, transform: `translateX(${(1 - q) * 700}px) rotate(${-3 * q}deg)`}}>
        <div style={{display: 'inline-block', maxWidth: 720, padding: '34px 40px', borderRadius: '42px 42px 10px 42px', background: C.salvia, color: C.monte, fontWeight: 700, fontSize: 50, lineHeight: 1.2, boxShadow: '0 30px 70px rgba(0,0,0,.35)'}}>{L[0]}</div>
        <div style={{marginTop: 24, display: 'inline-flex', alignItems: 'center', gap: 16, padding: '16px 28px', borderRadius: 999, background: C.florc, color: C.monte, fontWeight: 800, fontSize: 40,
          transform: `scale(${k}) rotate(${-4 * k}deg)`, opacity: k > 0.02 ? 1 : 0}}>
          <svg width={44} height={44} viewBox="0 0 24 24"><circle cx={12} cy={12} r={10} fill="none" stroke={C.monte} strokeWidth={2.6} /><path d={`M12 12 L12 6`} stroke={C.monte} strokeWidth={2.6} strokeLinecap="round" transform={`rotate(${t * 220} 12 12)`} /><path d="M12 12 L16 14" stroke={C.monte} strokeWidth={2.6} strokeLinecap="round" /></svg>
          {L[1]}</div>
      </div>;
    }
    case 'hold': {
      // botón de enviar que se deja presionado (anillo se llena) y sale el calendario
      const q = sp(t - 0.05, fps);
      const ring = interpolate(t, [0.2, Math.max(0.8, cue(0) - 0.1)], [0, 1], {...clamp, easing: Easing.inOut(Easing.quad)});
      const press = 1 - 0.1 * Math.min(1, ring * 4) * (ring < 1 ? 1 : 0);
      const k = sp(t - cue(0), fps, {damping: 8, mass: 0.5, stiffness: 220});
      const L = beat.labels ?? ['Hasta 14 días'];
      return <div style={{marginTop: 90, display: 'flex', alignItems: 'center', gap: 50}}>
        <svg width={260} height={260} viewBox="0 0 100 100" style={{transform: `scale(${q * press})`}}>
          <circle cx={50} cy={50} r={46} fill="none" stroke={C.niebla} strokeOpacity={0.18} strokeWidth={6} />
          <circle cx={50} cy={50} r={46} fill="none" stroke={C.florc} strokeWidth={6} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - ring} transform="rotate(-90 50 50)" strokeLinecap="round" />
          <circle cx={50} cy={50} r={36} fill={C.florc} />
          <path d="M37 34 L67 50 L37 66 L41 50 Z" fill={C.monte} />
        </svg>
        <div style={{padding: '28px 40px', borderRadius: 26, background: C.niebla, color: C.monte, fontWeight: 800, fontSize: 64, transform: `scale(${k}) rotate(${5 * k}deg)`, opacity: k > 0.02 ? 1 : 0, boxShadow: '0 20px 50px rgba(0,0,0,.3)'}}>
          <div style={{fontSize: 30, color: C.ocre, marginBottom: 6}}>Programar envío</div>{L[0]}</div>
      </div>;
    }
    default: return null;
  }
};

// ---------- golpe (escena corta) ----------
const BeatView: React.FC<{beat: Beat; idx: number}> = ({beat, idx}) => {
  const t = useSec(); const {fps} = useVideoConfig(); const P = PAL[beat.bg];
  const dur = beat.to - beat.from;
  // revelado: círculo que crece desde un punto, o barrido vertical (alterna)
  const r = interpolate(t, [0, 0.28], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const mode = idx === 0 ? 'none' : idx % 3 === 0 ? 'wipe' : idx % 3 === 1 ? 'circle' : 'slide';
  const cx = 20 + random(`cx${idx}`) * 60, cy = 30 + random(`cy${idx}`) * 40;
  const clip = mode === 'circle' ? `circle(${r * 150}% at ${cx}% ${cy}%)` : mode === 'wipe' ? `inset(${(1 - r) * 100}% 0 0 0)` : 'none';
  const slide = mode === 'slide' ? (1 - r) * 1080 : 0;
  // cámara: golpe de zoom al entrar + deriva lenta + micro sacudida
  const punch = 1 + 0.12 * (1 - sp(t, fps, {damping: 14, mass: 0.6, stiffness: 120}));
  const drift = 1 + 0.035 * (t / Math.max(dur, 0.5));
  const shake = beat.bg === 'flor' ? Math.sin(t * 60) * 6 * Math.max(0, 1 - t * 4) : 0;
  const hasVis = !!beat.visual && !['spark', 'num1', 'num2', 'num3'].includes(beat.visual);
  return (
    <AbsoluteFill style={{background: P.bg, clipPath: clip, transform: `translateX(${slide}px)`}}>
      <AbsoluteFill style={{transform: `scale(${punch * drift}) translate(${shake}px, ${shake * 0.5}px) rotate(${(random(`rot${idx}`) - 0.5) * 1.6}deg)`,
        padding: '0 90px', justifyContent: hasVis ? 'flex-start' : 'center', paddingTop: hasVis ? 330 : 0}}>
        <Visual beat={{...beat, visual: ['spark', 'num1', 'num2', 'num3'].includes(beat.visual || '') ? beat.visual : null}} />
        <Kinetic beat={beat} seed={idx} />
        {hasVis && <Visual beat={beat} />}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Outro: React.FC = () => {
  const t = useSec(); const {fps} = useVideoConfig();
  const r = interpolate(t, [0, 0.3], [0, 1], {...clamp, easing: Easing.inOut(Easing.cubic)});
  const q = sp(t - 0.1, fps, {damping: 10, mass: 0.9, stiffness: 110});
  const w = sp(t - 0.7, fps); const h = sp(t - 1.1, fps);
  return (
    <AbsoluteFill style={{background: C.monte, clipPath: `circle(${r * 150}% at 50% 45%)`, alignItems: 'center', justifyContent: 'center'}}>
      <Molino size={330} spin={(1 - q) * -220 + t * 10} style={{transform: `rotate(${(1 - q) * -220 + t * 10}deg) scale(${q})`}} />
      <div style={{marginTop: 60, fontWeight: 800, fontSize: 92, letterSpacing: '-0.04em', color: C.niebla, transform: `translateY(${(1 - w) * 80}px)`, opacity: w}}>damiana digital</div>
      <div style={{marginTop: 26, fontWeight: 800, fontSize: 48, color: C.florc, transform: `scale(${h})`}}>Síguenos @damiana_digital</div>
    </AbsoluteFill>
  );
};

export const Dyn: React.FC<DynProps> = ({beats, outro, audio}) => {
  const {fps} = useVideoConfig(); const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{background: C.monte, fontFamily: 'Manrope'}}>
      <style>{fontFace}</style>
      {beats.map((b, i) => (
        <Sequence key={i} from={Math.round(b.from * fps)} durationInFrames={Math.round((Math.min(b.to + 0.4, outro.from + 0.4) - b.from) * fps)}>
          <BeatView beat={b} idx={i} />
        </Sequence>
      ))}
      <Sequence from={Math.round(outro.from * fps)}><Outro /></Sequence>
      <AbsoluteFill style={{pointerEvents: 'none', opacity: 0.09, mixBlendMode: 'overlay',
        backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' seed='${f % 7}' stitchTiles='stitch'/></filter><rect width='300' height='300' filter='url(%23n)'/></svg>")`}} />
      {audio && <Audio src={staticFile(audio)} />}
    </AbsoluteFill>
  );
};
