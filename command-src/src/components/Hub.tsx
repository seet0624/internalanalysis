// 老板首页的「AI 中枢」：中间一束能量核心，AI 成员围着转；光点沿着轨道一棒交一棒。
// 只有外观会一直动；数字、气泡、时间线全部来自云端真实纪录，没有就写没有，不编。
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BadgeCheck, Brain, Bug, ClipboardCheck, Code2, Eye, FileSpreadsheet, Headset, ListChecks, MessageCircle, Palette, Rocket, Search, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';
import type { Person } from '../types';
import { useAgo, useLang } from '../lib/i18n';
import { cn } from '../lib/cn';

const ICON: Record<string, LucideIcon> = {
  'ceo-02': Brain, 'review-06': ListChecks, 'review-02': Code2, 'review-03': ShieldCheck, 'review-04': Bug, 'review-05': Palette, 'review-07': BadgeCheck, 'dev-23': Eye,
  'dev-22': Code2, 'tech-27': Rocket, 'dev-61': Search, 'uiux-70': Palette, 'uiux-18': Search
};
const DEPT_ICON: Record<string, LucideIcon> = { cs: ClipboardCheck, claude: MessageCircle, techsup: FileSpreadsheet, orders: FileSpreadsheet, complaint: Headset, tech: Code2, uiux: Palette, review: ShieldCheck };
export const iconOf = (p: Person): LucideIcon => ICON[p.id] ?? DEPT_ICON[p.dept] ?? Sparkles;
const COLORS = ['#F5C451', '#4FD1C5', '#B794F6', '#FF7A59', '#60A5FA', '#F472B6', '#7DD87D', '#38D5F2', '#FFA94D', '#A3B8FF'];
export const colorOf = (i: number) => COLORS[i % COLORS.length];

export type HubLine = { id: string; who: string; text: string; t: number; tag: string };

export function Hub({ people, picked, onPick, states, paused, lines }: { people: Person[]; picked: string; onPick: (id: string) => void; states: Record<string, string>; paused: boolean; lines: HubLine[] }) {
  const { tr } = useLang();
  const ago = useAgo();
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), nodes = useRef<(HTMLButtonElement | null)[]>([]), bubble = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  // 气泡只放现在画面上这些人真的说过、做过的事，一次一句
  const said = useMemo(() => lines.filter((x) => people.some((p) => p.id === x.who)).slice(0, 12), [lines, people]);
  useEffect(() => { const id = window.setInterval(() => setN((x) => x + 1), 7000); return () => window.clearInterval(id); }, []);
  const now = said.length ? said[n % said.length] : null;
  const st = useRef({ states, paused, say: -1, pick: -1, hold: 0, hover: false });
  st.current.states = states; st.current.paused = paused;
  st.current.say = now ? people.findIndex((p) => p.id === now.who) : -1;
  st.current.pick = people.findIndex((p) => p.id === picked);

  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!, still = matchMedia('(prefers-reduced-motion: reduce)');
    let W = 0, H = 0, raf = 0, last = 0, T = 0, rot = Math.PI / 2, dead = false;
    const thread = Array.from({ length: 54 }, (_, i) => ({ a: i * 2.399, r: .1 + ((i * 37) % 54) / 54 * .9, w: .16 + ((i * 13) % 10) / 34, k: 1.6 + ((i * 7) % 9) / 4, c: ['255,214,160', '160,190,255', '240,190,255', '255,255,255', '255,170,120'][i % 5] }));
    const spark = Array.from({ length: 34 }, (_, i) => ({ i: (i * 11) % 54, s: (i * .618) % 1, v: .025 + ((i * 5) % 9) / 160, z: 1.4 + ((i * 3) % 5) * .5 }));
    // 光点先画成一张小图，之后只贴图，才不会拖慢旧电脑
    const dot = (rgb: string) => { const d = document.createElement('canvas'); d.width = d.height = 48; const x = d.getContext('2d')!, r = x.createRadialGradient(24, 24, 0, 24, 24, 24); r.addColorStop(0, '#fff'); r.addColorStop(.2, `rgba(${rgb},.95)`); r.addColorStop(.5, `rgba(${rgb},.28)`); r.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = r; x.fillRect(0, 0, 48, 48); return d; };
    const blue = dot('70,140,255'), warm = dot('255,196,120');
    const put = (img: HTMLCanvasElement, x: number, y: number, s: number) => g.drawImage(img, x - s / 2, y - s / 2, s, s);

    function frame(dt: number) {
      const m = people.length, S = st.current;
      const cx = W / 2, cy = H * .47, Rx = Math.min(W * .4, H * .82), Ry = Math.min(H * .33, Rx * .56), hh = Math.min(H * .72, 560), wide = Math.min(W * .15, 118);
      T += dt;
      // 点了谁，谁就转到最前面停一下；平时慢慢转，滑鼠在上面就停住，才点得到
      if (performance.now() < S.hold && S.pick >= 0) { let d = (Math.PI / 2 - S.pick / m * Math.PI * 2 - rot) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; rot += d * Math.min(1, dt * 4); }
      else if (!S.hover) rot += dt * .06;
      g.clearRect(0, 0, W, H);
      let q = g.createRadialGradient(cx, cy + hh * .1, 0, cx, cy + hh * .1, Math.max(Rx, hh * .8)); q.addColorStop(0, 'rgba(28,92,255,.42)'); q.addColorStop(.35, 'rgba(18,58,190,.2)'); q.addColorStop(1, 'rgba(6,14,40,0)'); g.fillStyle = q; g.fillRect(0, 0, W, H);
      g.save(); g.translate(cx, cy + hh * .5); g.scale(1, .24); q = g.createRadialGradient(0, 0, 0, 0, 0, Rx * .72); q.addColorStop(0, 'rgba(40,110,255,.55)'); q.addColorStop(1, 'rgba(20,60,200,0)'); g.fillStyle = q; g.beginPath(); g.arc(0, 0, Rx * .72, 0, 7); g.fill(); g.restore();
      g.lineWidth = 1; g.strokeStyle = 'rgba(96,150,255,.26)'; g.beginPath(); g.ellipse(cx, cy, Rx, Ry, 0, 0, 7); g.stroke();
      const at = (i: number) => { const a = i / m * Math.PI * 2 + rot; return { x: cx + Math.cos(a) * Rx, y: cy + Math.sin(a) * Ry, z: Math.sin(a), a }; };
      const link = (i: number) => {
        const p = at(i), on = S.states[people[i].id] === '工作中', hot = S.say === i;
        g.strokeStyle = hot ? 'rgba(255,214,160,.8)' : on ? 'rgba(130,180,255,.6)' : 'rgba(130,160,220,.22)'; g.lineWidth = hot ? 1.6 : 1; g.setLineDash([2, 5]); g.lineDashOffset = -T * (on || hot ? 26 : 5); g.beginPath(); g.moveTo(cx, cy); g.lineTo(p.x, p.y); g.stroke(); g.setLineDash([]);
        if (on || hot) { const f = (T * .4 + i * .3) % 1; put(hot ? warm : blue, p.x + (cx - p.x) * f, p.y + (cy - p.y) * f, 15); }
      };
      for (let i = 0; i < m; i++) if (at(i).z < 0) link(i);
      g.globalCompositeOperation = 'lighter';
      const X = (t: typeof thread[number], s: number) => { const e = Math.pow(Math.sin(Math.PI * s), .8); return cx + e * wide * (Math.cos(t.a + T * t.w + s * t.k) * t.r + .16 * Math.sin(s * 9 + T * .8 + t.a)); }, Y = (s: number) => cy - hh / 2 + s * hh;
      thread.forEach((t, i) => { g.strokeStyle = `rgba(${t.c},${.13 + .15 * (.5 + .5 * Math.sin(T * .9 + i))})`; g.lineWidth = i % 7 ? .8 : 1.5; g.beginPath(); for (let k = 0; k <= 26; k++) { const s = k / 26; if (k) g.lineTo(X(t, s), Y(s)); else g.moveTo(X(t, s), Y(s)); } g.stroke(); });
      g.globalAlpha = .6; put(blue, cx, cy, wide * 2.8); put(blue, cx, cy + hh * .12, wide * 1.5); g.globalAlpha = 1;
      spark.forEach((p, i) => { p.s = (p.s + dt * p.v) % 1; put(i % 4 ? blue : warm, X(thread[p.i], p.s), Y(p.s), 9 * p.z); });
      if (m > 1) for (let k = 0; k < 2; k++) for (let j = 0; j < 14; j++) { const a = T * .42 + k * Math.PI - j * .028; g.globalAlpha = 1 - j / 14; put(k ? warm : blue, cx + Math.cos(a) * Rx, cy + Math.sin(a) * Ry, 15 - j * .8); }   // 沿轨道跑的接力光点
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < m; i++) if (at(i).z >= 0) link(i);
      nodes.current.forEach((b, i) => { if (!b || i >= m) return; const p = at(i), k = .86 + p.z * .16; b.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-32px) scale(${k})`; b.style.zIndex = String(20 + Math.round(p.z * 10)); b.style.opacity = String(.8 + p.z * .2); });
      const b = bubble.current; if (b && S.say >= 0) { const p = at(S.say), w = b.offsetWidth, h = b.offsetHeight, x = Math.max(8, Math.min(W - w - 8, p.x + (p.x < cx ? 34 : -w - 34))), y = Math.max(8, Math.min(H - h - 8, p.y - h - 26)); b.style.transform = `translate(${x}px,${y}px)`; }
    }
    function size() { const r = Math.min(2, devicePixelRatio || 1); W = c.clientWidth; H = c.clientHeight; c.width = W * r; c.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); if (still.matches && W) frame(0); }
    function loop(t: number) { if (dead) return; raf = requestAnimationFrame(loop); if (t - last < 30 || !W || st.current.paused) return; const dt = Math.min(.05, (t - last) / 1000); last = t; if (still.matches) { if (performance.now() < st.current.hold || st.current.say >= 0) frame(0); return; } frame(dt); }
    const ro = new ResizeObserver(size); ro.observe(c); size(); raf = requestAnimationFrame(loop);
    return () => { dead = true; cancelAnimationFrame(raf); ro.disconnect(); };
  }, [people]);

  const speaker = now ? people.find((p) => p.id === now.who) : null;
  return (
    <div ref={box} className="hub absolute inset-0 overflow-hidden" onPointerLeave={() => { st.current.hover = false; }}>
      <canvas ref={cv} aria-hidden className="absolute inset-0 size-full" />
      {people.map((p, i) => {
        const I = iconOf(p), on = p.id === picked, st8 = states[p.id] ?? '待命', work = st8 === '工作中';
        return (
          <button key={p.id} ref={(e) => { nodes.current[i] = e; }} type="button" aria-pressed={on} aria-label={`${tr(p.name)}，${tr(p.title)}，${st8}`}
            onPointerEnter={(e) => { if (e.pointerType === 'mouse') st.current.hover = true; }} onPointerLeave={() => { st.current.hover = false; }} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) st.current.hover = true; }} onBlur={() => { st.current.hover = false; }}
            onClick={() => { st.current.hold = performance.now() + 12000; onPick(p.id); }}
            style={{ '--c': colorOf(i) } as CSSProperties} className={cn('hub-node', on && 'on', work && 'work')}>
            <span className="hub-ring"><I className="size-6" /></span>
            <b>{tr(p.name)}</b><small>{st8}</small>
          </button>
        );
      })}
      {now && speaker && (
        <div ref={bubble} key={now.id} className="hub-say" aria-hidden>
          <div><b>{tr(speaker.name)}</b><span>{now.tag} · {ago((Date.now() - now.t) / 60000)}</span></div>
          <p>{now.text}</p>
        </div>
      )}
    </div>
  );
}

// 过去 24 小时：线 = 每小时有几句对话和几个动作；菱形 = 任务动作。全部来自云端
export function Timeline({ marks, talk }: { marks: { id: string; t: number; label: string }[]; talk: number[] }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(id); }, []);
  const from = now - 864e5, seen = marks.filter((x) => x.t >= from && x.t <= now);
  const bin = new Array(48).fill(0); [...talk, ...seen.map((x) => x.t)].forEach((t) => { const i = Math.floor((t - from) / 18e5); if (i >= 0 && i < 48) bin[i]++; });
  const top = Math.max(3, ...bin), pts = bin.map((v, i) => [i / 47 * 1000, 44 - v / top * 30]);
  const d = pts.map((p, i) => (i ? `C${pts[i - 1][0] + 10},${pts[i - 1][1]} ${p[0] - 10},${p[1]} ${p[0]},${p[1]}` : `M${p[0]},${p[1]}`)).join('');
  const hour = (t: number) => new Date(t).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  return (
    <section aria-label="过去 24 小时" className="relative h-[92px] shrink-0 border-t border-[#1B2A4A] bg-[#070B16]/90 px-4 pt-1 md:px-6">
      <svg viewBox="0 0 1000 50" preserveAspectRatio="none" className="h-[52px] w-full overflow-visible" aria-hidden><path d={d + 'L1000,50L0,50Z'} fill="rgba(40,110,255,.16)" /><path d={d} fill="none" stroke="#3B82F6" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>
      <div className="absolute inset-x-4 top-1 h-[52px] md:inset-x-6">{seen.slice(-12).map((x) => <span key={x.id} title={`${hour(x.t)} ${x.label}`} className="absolute top-0 h-full border-l border-[#F5C451]/60" style={{ left: `${(x.t - from) / 864e5 * 100}%` }}><i className="absolute -left-[4.5px] top-0 size-2 rotate-45 bg-[#F5C451]" /></span>)}</div>
      <div className="num flex justify-between text-xs text-[#8FA3C8]"><span>{hour(from)}</span><span className="hidden sm:inline">过去 24 小时 · {talk.filter((t) => t >= from && t <= now).length} 句对话 · {seen.length} 个任务动作</span><span>现在</span></div>
    </section>
  );
}
