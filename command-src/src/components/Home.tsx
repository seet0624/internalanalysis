// 老板首页「AI 中枢」：上面 Logo + 部门分页 + 数字；中间 AI 成员围着核心转；左边 AI 之间说了什么；
// 右边是点到的那位 AI 的工作台（交代工作、看成果）；下面是过去 24 小时。其他功能在左上角的选单。
import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCheck, FileSpreadsheet, Package, Menu, ScrollText } from 'lucide-react';
import { useStore } from '../lib/store';
import { useAgo, useLang } from '../lib/i18n';
import { cloud } from '../lib/cloud';
import { useLive, type Mission, type MissionEventKind } from '../lib/live';
import { CORE_DEPTS } from '../lib/company';
import { avatarUrl } from '../lib/look';
import { short, sortedDepts } from './OfficeHUD';
import { Hub, Timeline, colorOf, type HubLine } from './Hub';
import { AgentCard, isOpen, nextRound, stateOf, waitsBoss } from './AgentCard';
import { cn } from '../lib/cn';


export function HomeHeader({ onMenu }: { onMenu: () => void }) {
  const s = useStore();
  const { tr } = useLang();
  const depts = useMemo(() => sortedDepts(s.model, s.canEnter, false), [s.model, s.canEnter]);
  const core = depts.filter((d) => CORE_DEPTS.includes(d.id) && d.id !== 'claude');
  const rest = depts.filter((d) => !core.includes(d));
  const go = (id: string) => { s.setRoom(id); s.setSection('overview'); };
  // 同事提出、等老板批准的规则修改有几个；读不到就不显示数字
  const mode = useLive().mode, [wait, setWait] = useState(0), [blind, setBlind] = useState(false);
  useEffect(() => {
    if (mode !== 'cloud') return;
    const load = () => { if (!document.hidden) void cloud().from('hq_rule_changes').select('id', { count: 'exact', head: true }).eq('status', 'pending').then(({ count, error }) => { setBlind(!!error); if (!error) setWait(count ?? 0); }); };
    load(); const id = window.setInterval(load, 60000); document.addEventListener('visibilitychange', load);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', load); };
  }, [mode]);
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 border-b border-[#232833] px-4 py-3 md:px-8">
      <button type="button" onClick={onMenu} aria-label="选单" className="grid size-10 place-items-center rounded-lg text-[#C8D0DC] hover:bg-white/10"><Menu className="size-5" /></button>
      <div className="flex items-center gap-2.5 text-base font-bold">
        <img src="../hq/brand/shuyi-logo-64.png" alt="" width={28} height={28} className="size-7" />数易 · AI 指挥中心
      </div>
      <nav aria-label="部门" className="order-last flex w-full min-w-0 items-center gap-1 overflow-x-auto md:order-none md:w-auto md:flex-1 md:flex-wrap">
        <button type="button" aria-pressed={s.hub} onClick={() => { s.setHub(true); s.setSection('overview'); }} className={cn('h-9 shrink-0 rounded-lg px-3.5 text-sm transition-colors', s.hub ? 'bg-[#2A303C] font-bold text-white' : 'text-[#9AA7BD] hover:text-white')}>核心循环</button>
        {core.map((d) => {
          const on = !s.hub && d.id === s.room;
          return (
            <button key={d.id} type="button" aria-pressed={on} onClick={() => go(d.id)}
              className={cn('h-9 shrink-0 rounded-lg px-3.5 text-sm transition-colors', on ? 'bg-[#2A303C] font-bold text-white' : 'text-[#9AA7BD] hover:text-white')}>
              {short(tr(d.name))}<span className="num ml-1.5 text-xs text-[#9AA7BD]">{s.model.people.filter((p) => p.dept === d.id && p.type === 'ai').length}</span>
            </button>
          );
        })}
        {rest.length > 0 && (
          <select aria-label="其他部门" value={s.hub || core.some((d) => d.id === s.room) ? '' : s.room} onChange={(e) => e.target.value && go(e.target.value)}
            className="h-9 shrink-0 rounded-lg border border-[#343B49] bg-transparent px-2 text-sm text-[#9AA7BD]">
            <option value="">其他部门…</option>
            {rest.map((d) => <option key={d.id} value={d.id}>{tr(d.name)}</option>)}
          </select>
        )}
      </nav>
      <div className="ml-auto flex items-center gap-1">
        {/* 窄屏只放图标（文字给读屏），标题列才不会被挤成好几行 */}
        <a href="../rules/" title={wait ? `规则中心：${wait} 个修改等你批准` : blind ? '规则中心（读不到有没有修改等你批准）' : '规则中心'} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-[#F5C451] hover:bg-white/10"><ScrollText className="size-4" /><span className="hidden min-[1100px]:inline">规则中心</span>{wait > 0 && <b className="num rounded-full bg-[#D93025] px-1.5 text-xs text-white">{wait}<span className="sr-only"> 个修改等你批准</span></b>}</a>
        <a href="../name/" aria-label="名字审核" title="名字审核" className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-[#C8D0DC] hover:bg-white/10"><ClipboardCheck className="size-4" /><span className="hidden min-[1400px]:inline">名字审核</span></a>
        <a href="../tech/" aria-label="技术单审核" title="技术单审核" className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-[#C8D0DC] hover:bg-white/10"><FileSpreadsheet className="size-4" /><span className="hidden min-[1400px]:inline">技术单审核</span></a>
        <a href="../bjp/" aria-label="保健品分督导" title="保健品分督导" className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-[#C8D0DC] hover:bg-white/10"><Package className="size-4" /><span className="hidden min-[1400px]:inline">保健品分督导</span></a>
      </div>
    </header>
  );
}

// AI 互动：AI 员工之间真的交换的讯息（任务流程每一步 + 任务讨论），谁 → 谁、说了什么，即时更新
const KIND: Partial<Record<MissionEventKind, { verb: string; to?: string }>> = {
  created: { verb: '派了任务', to: 'AI CEO' }, plan: { verb: '交计划', to: '审核部' }, assign: { verb: '分工', to: '团队' },
  review: { verb: '审核意见', to: 'Aria' }, revise: { verb: '要求修改', to: 'Aria' }, approve: { verb: '批准', to: '团队' },
  progress: { verb: '回报进度', to: 'Aria' }, result: { verb: '交成果', to: '审核部' }, accept: { verb: '验收通过', to: '老板' },
  reject: { verb: '退回重做', to: '团队' }, comment: { verb: '留言' }, status: { verb: '改状态' }
};
function AIFeed({ onPick }: { onPick: (id: string) => void }) {
  const s = useStore();
  const { tr } = useLang();
  const ago = useAgo();
  const { events, chat, missions, mode } = useLive();
  const [open, setOpen] = useState(true);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 30000); return () => window.clearInterval(id); }, []);
  const items = useMemo(() => {
    const no = (id?: string) => missions.find((m) => m.id === id)?.no;
    // 只有后端盖章是老板（或本机模式，只有老板自己在写）才写「老板」：actor 可以造假
    const from = (e: { actor: string; authorRole?: string }) => (e.actor === 'ceo-01' && e.authorRole && e.authorRole !== 'boss' ? 'system' : e.actor);
    const a = events.map((e) => {
      const k = KIND[e.kind], f = from(e);
      // 流程上的下一棒；自己交给自己（Aria → Aria、老板 → 老板）就不画箭头
      const to = k?.to && !((k.to === 'Aria' && f === 'ceo-02') || (k.to === '老板' && f === 'ceo-01') || (k.to === 'AI CEO' && f === 'ceo-02')) ? k.to : undefined;
      return { id: 'e' + e.id, from: f, t: e.t, text: e.text, verb: k?.verb ?? '', to, no: no(e.mission) };
    });
    // 任务讨论（不放闲聊；排在未来的讨论 live.ts 时间到了才给）；老板派任务那句跟「派了任务」重复，不放
    const b = chat.filter((m) => m.ch === 'mission' && !m.smallTalk && !(m.from === 'ceo-01' && m.text.startsWith('派了新任务')))
      .map((m) => ({ id: 'c' + m.id, from: m.from, t: m.t, text: m.text, verb: '说', to: m.to, no: no(m.mission) }));
    return [...a, ...b].sort((x, y) => y.t - x.t).slice(0, 30);
  }, [events, chat, missions]);
  const who = (id: string) => (id === 'ceo-01' ? '老板' : id === 'system' ? '系统' : s.model.people.find((p) => p.id === id) ? tr(s.model.people.find((p) => p.id === id)!.name) : id);
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="pointer-events-auto self-start rounded-full border border-[#2A303C] bg-[#161A21]/90 px-4 py-2 text-sm backdrop-blur">AI 互动 ▸</button>;
  }
  return (
    <section aria-label="AI 互动" className="pointer-events-auto flex max-h-full w-full flex-col rounded-2xl border border-[#1E2C4C] bg-[#0A101F]/90">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <strong className="text-sm">AI 互动</strong>
        <button type="button" onClick={() => setOpen(false)} aria-label="收起 AI 互动" className="grid size-8 place-items-center rounded-lg text-[#9AA7BD] hover:bg-white/10">×</button>
      </div>
      {mode === 'local' && <p className="mx-3 mb-2 rounded-lg bg-[#F9AB00]/15 px-3 py-2 text-xs text-[#FDD663]">现在是本机模式：AI 团队看不到这台电脑的资料。请登出再登入，连上云端。</p>}
      {items.length === 0 ? <p className="px-4 pb-4 text-sm text-[#9AA7BD]">{mode === 'connecting' ? '连云端中…' : mode === 'local' ? '本机模式没有 AI 团队的互动。' : '还没有互动。派一个任务，AI 团队每小时 :35 会接手，这里会看到他们之间说了什么。'}</p> : (
        <ol className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 pb-3">
          {items.map((x) => {
            const p = s.model.people.find((q) => q.id === x.from);
            return (
              <li key={x.id}>
                <button type="button" disabled={p?.type !== 'ai'} onClick={() => p && onPick(p.id)} className="flex w-full gap-2.5 rounded-lg p-1.5 text-left enabled:hover:bg-white/5">
                  {p ? <img src={avatarUrl(p, 56)} alt="" className="size-7 shrink-0 rounded-lg" /> : <span className="size-7 shrink-0 rounded-lg bg-[#2A303C]" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-1.5 text-[13px]">
                      <b>{who(x.from)}</b>
                      {x.to && <span className="text-[#9AA7BD]">→ {who(x.to)}</span>}
                      {x.verb && <span className="rounded bg-white/5 px-1 text-[11px] text-[#C8D0DC]">{x.verb}</span>}
                      {x.no && <span className="text-[11px] text-[#D7AEFB]">{x.no}</span>}
                      <span className="ml-auto text-[11px] text-[#6B7385]">{ago((now - x.t) / 60000)}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-3 block text-xs leading-relaxed text-[#C8D0DC]">{x.text}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// 核心循环：派任务 → 规划 → 看计划 → 执行 → 审核 → 验收，再回到规划（跟每小时那一轮的流程一样）
const LOOP = ['ceo-02', 'review-06', 'dev-22', 'uiux-70', 'claude-r0', 'techsup-r0', 'review-02', 'review-07'];
const STAGES: { label: string; keys: Mission['status'][] }[] = [{ label: '规划', keys: ['new', 'planning'] }, { label: '看计划', keys: ['plan_review'] }, { label: '执行', keys: ['executing', 'rework'] }, { label: '验收', keys: ['result_review'] }];

export function Home() {
  const s = useStore();
  const { tr } = useLang();
  const { missions, events, chat, reports, mode, stale } = useLive();
  const desk = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState('ceo-02');
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 15000); return () => window.clearInterval(id); }, []);
  // model 每分钟会重算一次；名单没变就沿用同一份，动画才不会每分钟跳一下
  const ids = s.hub ? LOOP.filter((id) => s.model.people.some((p) => p.id === id)) : s.model.people.filter((p) => p.dept === s.room && p.type === 'ai').map((p) => p.id);
  const key = ids.join();
  const people = useMemo(() => key.split(',').map((id) => s.model.people.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (people.length && !people.some((p) => p.id === picked)) setPicked(people[0].id); }, [people]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = missions.filter(isOpen), wait = open.filter((m) => waitsBoss(m, events)), states = useMemo(() => Object.fromEntries(people.map((p) => [p.id, stateOf(missions, p.id)])), [missions, people]);
  const doneToday = missions.filter((m) => m.status === 'done' && new Date(m.updatedAt).toDateString() === new Date(now).toDateString()).length;
  const no = (id?: string) => missions.find((m) => m.id === id)?.no ?? '';
  const lines = useMemo<HubLine[]>(() => [
    ...events.map((e) => ({ id: 'e' + e.id, who: e.actor, text: e.text, t: e.t, tag: no(e.mission) || '任务' })),
    ...chat.filter((m) => m.ch === 'mission' || m.ch === 'team').map((m) => ({ id: 'c' + m.id, who: m.from, text: m.text, t: m.t, tag: m.smallTalk ? '闲聊' : no(m.mission) || '对话' }))
  ].filter((x) => x.who !== 'ceo-01' && Date.now() - x.t < 864e5).sort((a, b) => b.t - a.t).slice(0, 40), [events, chat, missions]); // eslint-disable-line react-hooks/exhaustive-deps
  const marks = useMemo(() => events.map((e) => ({ id: e.id, t: e.t, label: `${no(e.mission)} ${KIND[e.kind]?.verb ?? ''}` })), [events, missions]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = people.length ? s.model.people.find((p) => p.id === picked) : undefined;
  const pick = (id: string) => { const p = s.model.people.find((x) => x.id === id); if (!p || p.type !== 'ai') return; if (!ids.includes(id)) { if (LOOP.includes(id)) s.setHub(true); else s.setRoom(p.dept); } setPicked(id); };
  // 手机：工作台在画面下面，点了 AI 就移过去
  const tap = (id: string) => { setPicked(id); if (window.innerWidth < 1024) desk.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
  const stat = (label: string, v: string | number, hot = false) => <div className="shrink-0"><dt className="text-xs text-[#8FA3C8]">{label}</dt><dd className={cn('num text-xl font-extrabold leading-tight', hot ? 'text-[#FF8E72]' : 'text-[#F8E3B0]')}>{v}</dd></div>;
  return (
    <div className="flex h-full flex-col overflow-y-auto bg-[#050812] lg:overflow-hidden">
      <dl className="flex shrink-0 items-center gap-x-7 gap-y-2 overflow-x-auto border-b border-[#1B2A4A] px-4 py-2.5 md:px-6">
        <div className="flex shrink-0 items-center gap-2 rounded-md border border-[#234079] px-3 py-1.5 text-xs"><i className={cn('size-2 rounded-full', mode === 'cloud' && !stale ? 'animate-pulseDot bg-[#4F8DFF]' : 'bg-[#F5C451]')} />{mode === 'cloud' ? (stale ? '即时更新断了，正在重连' : '云端连线中') : mode === 'local' ? '本机模式：请重新登入' : '连接中…'}</div>
        {stat('AI 成员', s.model.people.filter((p) => p.type === 'ai' && (p.id === 'ceo-02' || CORE_DEPTS.includes(p.dept))).length)}
        {stat('进行中', open.length)}{stat('今天完成', doneToday)}{stat('等你回话', wait.length, wait.length > 0)}{stat('下一轮', nextRound(now) + ' 分钟')}
      </dl>
      <div className="flex shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:shrink lg:flex-row">
        <div className="relative order-3 hidden w-[290px] shrink-0 p-3 xl:order-none xl:flex"><AIFeed onPick={pick} /></div>
        <div className="relative h-[62vh] min-h-[430px] shrink-0 lg:h-auto lg:min-h-0 lg:flex-1">
          <Hub people={people} picked={picked} onPick={tap} states={states} paused={s.section !== 'overview' && s.section !== 'building'} lines={lines} />
          <h1 className="pointer-events-none absolute left-4 top-3 text-2xl font-black tracking-wide text-[#F8E3B0] md:left-6">AI <span className="text-[#4F8DFF]">中枢</span><small className="mt-0.5 block text-[13px] font-normal tracking-normal text-[#A9BADB]">{s.hub ? '核心循环' : short(tr(s.model.departments.find((d) => d.id === s.room)!.name))} · {people.length} 位 AI</small></h1>
          {!people.length && <p className="absolute inset-0 grid place-items-center text-sm text-[#A9BADB]">这个部门没有 AI 成员</p>}
          <ol aria-label="任务走到哪一步" className="pointer-events-none absolute inset-x-4 bottom-2 mx-auto flex max-w-xl gap-1.5">{STAGES.map((x) => { const c = open.filter((m) => x.keys.includes(m.status)).length; return <li key={x.label} className={cn('flex-1 border-t-2 pt-1 text-center text-[13px]', c ? 'border-[#4F8DFF] font-bold text-white' : 'border-[#22345C] text-[#8FA3C8]')}>{x.label}{c > 0 && <span className="num ml-1 text-[#F5C451]">{c}</span>}</li>; })}</ol>
        </div>
        <div ref={desk} className="min-h-0 p-3 lg:flex lg:w-[390px] lg:shrink-0 lg:flex-col [&>section]:lg:flex-1">{cur && <AgentCard p={cur} color={colorOf(Math.max(0, ids.indexOf(cur.id)))} missions={missions} events={events} reports={reports} now={now} />}{!people.length && <p className="rounded-xl border border-dashed border-[#263757] px-3 py-8 text-center text-[13px] text-[#8FA3C8]">这个部门没有 AI 成员。<br />要交代工作，请回「核心循环」找 Aria。</p>}</div>
      </div>
      <Timeline marks={marks} talk={chat.filter((m) => m.from !== 'ceo-01').map((m) => m.t)} />
    </div>
  );
}
