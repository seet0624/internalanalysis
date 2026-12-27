// 每个 AI 成员自己的「交代工作」（输入）和「成果」（输出）。
// 交代 = 真的派一个任务，并指定由他负责；还是照公司流程：AI CEO 规划 → 审核部看 → 执行 → 验收。
import { useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { ChevronDown, ExternalLink, Send, Square } from 'lucide-react';
import type { Person } from '../types';
import { CORE_DEPTS } from '../lib/company';
import { useStore } from '../lib/store';
import { useAgo, useLang } from '../lib/i18n';
import { live, useLive, MISSION_STEPS, type CeoReport, type Mission, type MissionEvent, type MissionKind } from '../lib/live';
import { ACTIVE, elapsed } from './OfficeHUD';
import { cn } from '../lib/cn';
import { iconOf } from './Hub';

export const OPEN = [...ACTIVE, 'new'] as Mission['status'][];
export const isOpen = (m: Mission) => OPEN.includes(m.status);
const KIND_OF: Record<string, MissionKind> = { tech: 'code', uiux: 'design', cs: 'cs', claude: 'cs', techsup: 'cs' };
const ORDER = MISSION_STEPS.map((x) => x.key);
const VERB: Record<string, string> = { created: '派任务', plan: '计划', assign: '分工', review: '审核意见', revise: '要求修改', approve: '批准', progress: '进度', result: '成果', accept: '验收通过', reject: '退回重做', comment: '留言', status: '状态' };
// 每小时 :35 开工（排程写的是 35 分）
export const nextRound = (now: number) => { const d = new Date(now); d.setSeconds(0, 0); d.setMinutes(35); if (d.getTime() <= now) d.setTime(d.getTime() + 36e5); return Math.max(1, Math.ceil((d.getTime() - now) / 60000)); };
// AI CEO 问了你、你还没回
export const waitsBoss = (m: Mission, events: MissionEvent[]) => { if (!isOpen(m)) return false; const l = events.filter((e) => e.mission === m.id); const q = l.map((e) => e.actor === 'ceo-02' && e.kind === 'comment').lastIndexOf(true); return q >= 0 && !l.slice(q + 1).some((e) => e.authorRole === 'boss' || (!e.authorRole && e.actor === 'ceo-01')); };

// 每位 AI、每个任务各有自己的草稿：换人、收起、换部门都还在；送成功只清自己那一份
const kept: Record<string, string> = {}, watch = new Set<() => void>();
export const keep = (k: string, v: string) => { kept[k] = v; watch.forEach((f) => f()); };
export const useKept = (k: string) => useSyncExternalStore((f) => { watch.add(f); return () => { watch.delete(f); }; }, () => kept[k] ?? '');
// 圆圈和工作台用同一个算法：只看负责人；Aria 管全部
export const stateOf = (missions: Mission[], id: string): '工作中' | '等开工' | '待命' => { const l = missions.filter((m) => isOpen(m) && (id === 'ceo-02' || m.assignees.includes(id))); return l.some((m) => m.status !== 'new') ? '工作中' : l.length ? '等开工' : '待命'; };

function Output({ m, events, now, wait }: { m: Mission; events: MissionEvent[]; now: number; wait: boolean }) {
  const s = useStore();
  const { tr } = useLang();
  const ago = useAgo();
  const [open, setOpen] = useState(wait || isOpen(m));
  const offline = useLive().mode !== 'cloud', text = useKept(m.id), busy = !!useKept(m.id + ':busy'), err = useKept(m.id + ':err');
  const cur = ORDER.indexOf(m.status === 'rework' ? 'executing' : m.status), log = events.filter((e) => e.mission === m.id).slice(-8).reverse();
  const who = (id: string) => { const p = s.model.people.find((x) => x.id === id); return id === 'ceo-01' ? '你' : p ? tr(p.name) : id; };
  const reply = async (e: FormEvent) => {
    e.preventDefault(); if (!text.trim() || busy || offline) return;
    keep(m.id + ':busy', '1'); keep(m.id + ':err', '');
    const why = await live.commentMission(m.id, text.trim(), 'ceo-01');
    if (why) keep(m.id + ':err', why); else { keep(m.id, ''); s.flash('已经留言，下一轮会看到'); }
    keep(m.id + ':busy', '');
  };
  const stop = async () => {
    if (busy || offline || !confirm(`停止任务 ${m.no}「${m.title}」？\n任务会标成「已取消」。`)) return;
    keep(m.id + ':busy', '1'); keep(m.id + ':err', '');
    const why = await live.setMissionStatus(m.id, 'cancelled', 'ceo-01', '老板在首页按了「停止」。');
    if (why) keep(m.id + ':err', '停止：' + why); else s.flash(`已停止 ${m.no}`);
    keep(m.id + ':busy', '');
  };
  return (
    <li className={cn('rounded-xl border bg-[#0B1222]', wait ? 'border-[#F5C451]' : 'border-[#1E2C4C]')}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start gap-2 px-3 py-2.5 text-left">
        <span className="min-w-0 flex-1"><b className="line-clamp-2 text-sm font-semibold">{m.title}</b><span className="mt-0.5 block text-xs text-[#8FA3C8]">{m.no} · {m.status === 'cancelled' ? '已取消' : wait ? '等你回话' : m.status === 'rework' ? '退回修改' : MISSION_STEPS[cur]?.label} · {m.status === 'new' && !wait ? `${nextRound(now)} 分钟后开工` : isOpen(m) ? '已经 ' + elapsed(now - m.createdAt) : ago((now - m.updatedAt) / 60000)}</span></span>
        <ChevronDown className={cn('mt-0.5 size-4 shrink-0 text-[#8FA3C8] transition-transform', open && 'rotate-180')} />
      </button>
      {m.status !== 'cancelled' && <div className="flex gap-1 px-3 pb-2.5" role="img" aria-label={`第 ${cur + 1} 步，共 ${ORDER.length} 步`}>{ORDER.map((k, i) => <i key={k} className={cn('h-1 flex-1 rounded-full', i <= cur ? (m.status === 'done' ? 'bg-[#7DD87D]' : 'bg-[#3B82F6]') : 'bg-[#1E2C4C]')} />)}</div>}
      {open && (
        <div className="space-y-3 border-t border-[#1E2C4C] px-3 py-3 text-[13px] leading-relaxed">
          {m.result ? <div><h4 className="mb-1 text-xs text-[#F5C451]">成果</h4><p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words">{m.result}</p></div> : <p className="text-[#8FA3C8]">还没有成果。</p>}
          {m.links.filter((l) => /^https:\/\//.test(l.url)).map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-[#8AB4F8] hover:underline"><ExternalLink className="size-3.5" />{l.label || l.url}</a>)}
          {m.plan && <details><summary className="cursor-pointer text-xs text-[#8FA3C8]">看计划</summary><p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap break-words">{m.plan}</p></details>}
          {log.length > 0 && <details open={wait}><summary className="cursor-pointer text-xs text-[#8FA3C8]">经过（最近 {log.length} 条）</summary><ol className="mt-1.5 space-y-1.5">{log.map((e) => <li key={e.id}><span className="text-xs text-[#8FA3C8]">{who(e.actor)} · {VERB[e.kind]} · {ago((now - e.t) / 60000)}</span><span className="line-clamp-4 block break-words">{e.text}</span></li>)}</ol></details>}
          {isOpen(m) && <><form onSubmit={reply} className="flex gap-2"><input value={text} readOnly={busy} onChange={(e) => keep(m.id, e.target.value)} aria-label={`对 ${m.no} 补充一句`} placeholder={wait ? '回答他…' : '补充一句…'} className="hub-in h-9 min-w-0 flex-1 px-3" /><button type="submit" disabled={!text.trim() || busy || offline} className="h-9 rounded-lg bg-[#1D4ED8] px-3 font-semibold disabled:opacity-40">{busy ? <><i className="g-w g-w9" aria-hidden />处理中…</> : '送出'}</button></form>
            {m.scope === '2F' && <p className="text-xs text-[#FDD663]">国内客服看得到这个任务和你写的话。</p>}
            {err && <p role="alert" className="text-xs text-[#F28B82]">{err}</p>}
            <button type="button" onClick={stop} disabled={busy || offline} className="text-xs text-[#F28B82] hover:underline disabled:opacity-40"><Square className="mr-1 inline size-3 fill-current" />停止这个任务</button></>}
        </div>
      )}
    </li>
  );
}

export function AgentCard({ p, color, missions, events, reports, now }: { p: Person; color: string; missions: Mission[]; events: MissionEvent[]; reports: CeoReport[]; now: number }) {
  const s = useStore();
  const { tr } = useLang();
  const ago = useAgo();
  const I = iconOf(p), ceo = p.id === 'ceo-02', core = ceo || CORE_DEPTS.includes(p.dept), name = tr(p.name);
  const mode = useLive().mode, text = useKept(p.id), rush = !!useKept(p.id + ':rush'), sending = !!useKept(p.id + ':busy'), err = useKept(p.id + ':err');
  const cs = !ceo && s.model.departments.find((d) => d.id === p.dept)?.floor === '2F';   // 客服部、技术支持的任务，国内客服看得到
  const mine = useMemo(() => missions.filter((m) => ceo || m.assignees.includes(p.id) || events.some((e) => e.mission === m.id && e.actor === p.id)).sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.updatedAt - a.updatedAt), [missions, events, p.id, ceo]);
  const state = stateOf(missions, p.id), duty = p.history?.[0]?.ago === 0 ? tr(p.history[0].text) : '';
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim(); if (!t || sending || mode !== 'cloud') return;
    keep(p.id + ':busy', '1'); keep(p.id + ':err', '');
    const m = await live.createMission({ title: t.split('\n')[0].slice(0, 80), brief: ceo ? t : `${t}\n\n（老板指定：由 ${name} 负责）`, kind: KIND_OF[p.dept] ?? 'general', priority: rush ? 'urgent' : 'medium', teams: ceo || !core ? [] : [p.dept], assignees: ceo || !core ? [] : [p.id], scope: cs ? '2F' : 'company' }, 'ceo-01');
    keep(p.id + ':busy', '');
    if (typeof m === 'string') keep(p.id + ':err', m); else { keep(p.id, ''); keep(p.id + ':rush', ''); s.flash(`已交给 ${name}（${m.no}），${nextRound(Date.now())} 分钟后开工`); }
  };
  const last = ceo ? reports[reports.length - 1] : undefined;
  return (
    <section aria-label={`${name} 的工作台`} className="hub-card flex min-h-0 flex-col" style={{ borderTopColor: color }}>
      <header className="flex items-center gap-3 px-4 pt-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-full border-2" style={{ borderColor: color, color, boxShadow: `0 0 18px ${color}55` }}><I className="size-6" /></span>
        <span className="min-w-0 flex-1"><b className="block text-lg leading-tight">{name}</b><span className="text-[13px] text-[#A9BADB]">{tr(p.title)}</span></span>
        <span className={cn('rounded-full px-2.5 py-1 text-xs', state === '工作中' ? 'bg-[#1D4ED8]/35 text-[#BFD4FF]' : 'bg-white/5 text-[#A9BADB]')}>{state}</span>
      </header>
      {duty && <p className="px-4 pt-2 text-[13px] leading-relaxed text-[#C5D2EC]">{duty}</p>}
      <form onSubmit={send} className="px-4 pt-3">
        <label htmlFor="agent-in" className="text-[13px] font-semibold text-[#F5C451]">交代工作</label>
        <textarea id="agent-in" value={text} readOnly={sending} onChange={(e) => keep(p.id, e.target.value)} rows={3} placeholder={ceo ? '说你要什么，Aria 会决定谁来做' : `要 ${name} 做什么？`} className="hub-in mt-1.5 w-full resize-y px-3 py-2.5 text-[15px] leading-relaxed" />
        {!core && <p className="mt-1 text-xs text-[#FDD663]">他不在核心团队，会由 AI CEO 交给最接近的成员。</p>}
        {cs && <p className="mt-1 text-xs text-[#FDD663]">国内客服看得到这个任务和成果。内部的事请交给 Aria。</p>}
        {err && <p role="alert" className="mt-1 text-xs text-[#F28B82]">{err}</p>}
        {mode === 'local' && <p role="alert" className="mt-1 text-xs text-[#F28B82]">没连上云端，AI 看不到，所以现在不能交代。请登出再登入，写好的字先复制起来。</p>}
        <div className="mt-2 flex items-center gap-3"><label className="flex cursor-pointer items-center gap-1.5 text-[13px]"><input type="checkbox" checked={rush} onChange={(e) => keep(p.id + ':rush', e.target.checked ? '1' : '')} className="size-4 accent-[#F5C451]" />加急</label><span className="num ml-auto text-xs text-[#8FA3C8]">下一轮 {nextRound(now)} 分钟后</span><button type="submit" disabled={!text.trim() || sending || mode !== 'cloud'} className="flex h-10 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-40"><Send className="size-4" />{sending ? '送出中…' : mode === 'connecting' ? '连线中…' : '交代下去'}</button></div>
      </form>
      <h3 className="px-4 pb-2 pt-4 text-[13px] font-semibold text-[#F5C451]">{ceo ? '全公司的任务和成果' : '成果'}{mine.length > 0 && <span className="num ml-1.5 font-normal text-[#8FA3C8]">{mine.length}</span>}</h3>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {last && <details className="mb-2 rounded-xl border border-[#1E2C4C] bg-[#0B1222] px-3 py-2.5 text-[13px]"><summary className="cursor-pointer">Aria 最新报告 <span className="text-xs text-[#8FA3C8]">{ago((now - last.t) / 60000)}</span></summary><p className="mt-2 whitespace-pre-wrap leading-relaxed">{last.text}</p></details>}
        {mine.length ? <ul className="space-y-2">{mine.slice(0, 20).map((m) => <Output key={m.id} m={m} events={events} now={now} wait={waitsBoss(m, events)} />)}{mine.length > 20 && <li className="py-2 text-center text-xs text-[#8FA3C8]">这里列最新 20 件，全部在左上角选单的「派任务给 AI 团队」。</li>}</ul> : <p className="rounded-xl border border-dashed border-[#263757] px-3 py-5 text-center text-[13px] text-[#8FA3C8]">{name} 还没有接过任务。<br />在上面交代一件事，做完会放在这里。</p>}
      </div>
    </section>
  );
}
