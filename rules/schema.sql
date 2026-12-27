-- 规则中心：海外（os）、国内（cs）的规则、修改申请和修改记录。
-- 同事只能「提出」，老板批准才生效；老板自己改的马上生效。每一次都留一行记录：谁、几时、改前、改后、备注，不能改也不能删。
-- 网页只能读；要改一律走下面三个函数（proposal → decide / withdraw）。
create table public.hq_rules (
  id bigint generated always as identity primary key,
  side text not null check (side in ('os', 'cs')),
  category text not null check (char_length(category) between 1 and 30),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 8000),
  active boolean not null default true,
  version int not null default 1,
  updated_at timestamptz not null default now()
);
create table public.hq_rule_changes (
  id bigint generated always as identity primary key,
  rule_id bigint references public.hq_rules(id),          -- 新增的在批准以后才有
  side text not null check (side in ('os', 'cs')),
  action text not null check (action in ('add', 'edit', 'off', 'on')),
  before jsonb, after jsonb not null,
  base_version int,                                       -- 提出时看到的是第几版；批准时对不上就不能盖掉
  note text not null default '' check (char_length(note) <= 500),
  by_role text not null, by_account text, by_name text not null check (char_length(by_name) between 1 and 20),
  at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  decided_at timestamptz, decided_note text not null default '' check (char_length(decided_note) <= 500)
);
create index hq_rules_side on public.hq_rules (side, category);
create index hq_rule_changes_rule on public.hq_rule_changes (rule_id);
create index hq_rule_changes_at on public.hq_rule_changes (side, at desc);

alter table public.hq_rules enable row level security;
alter table public.hq_rule_changes enable row level security;
revoke all on public.hq_rules, public.hq_rule_changes from anon, authenticated;
grant select on public.hq_rules, public.hq_rule_changes to authenticated;
create policy hq_rules_read on public.hq_rules for select to authenticated using ((select public.hq_role()) = 'boss' or (select public.hq_role()) = side);
create policy hq_rule_changes_read on public.hq_rule_changes for select to authenticated using ((select public.hq_role()) = 'boss' or (select public.hq_role()) = side);

-- 记录写下去就不能动：只准「等批准 → 批准 / 不批准 / 收回」这一次，连后台也不能改写或删掉
create function public.hq_rule_changes_keep() returns trigger language plpgsql set search_path to '' as $$
begin
  if tg_op = 'DELETE' then raise exception '修改记录不能删除' using errcode = '42501'; end if;
  if old.status <> 'pending' or new.status = 'pending'
    or (to_jsonb(new) - array['status', 'decided_at', 'decided_note', 'rule_id']) is distinct from (to_jsonb(old) - array['status', 'decided_at', 'decided_note', 'rule_id'])
    or (old.rule_id is not null and new.rule_id is distinct from old.rule_id) then
    raise exception '修改记录不能更改' using errcode = '42501'; end if;
  return new;
end $$;
create trigger hq_rule_changes_keep before update or delete on public.hq_rule_changes for each row execute function public.hq_rule_changes_keep();

-- 真的改规则（只给下面两个函数用）
create function public.hq_rule_apply(c public.hq_rule_changes) returns bigint language plpgsql security definer set search_path to '' as $$
declare v bigint := c.rule_id;
begin
  if c.action = 'add' then
    insert into public.hq_rules (side, category, title, body) values (c.side, c.after->>'category', c.after->>'title', c.after->>'body') returning id into v;
  else
    update public.hq_rules set category = c.after->>'category', title = c.after->>'title', body = c.after->>'body', active = (c.after->>'active')::boolean, version = version + 1, updated_at = now()
      where id = c.rule_id and version = c.base_version;
    if not found then raise exception '这条规则在提出以后又改过了，请看过新的内容再改一次' using errcode = '40001'; end if;
  end if;
  return v;
end $$;

-- 提出修改。老板提的马上生效；同事提的先等批准。回传 { id, status }
create function public.hq_rule_propose(p_side text, p_rule bigint, p_action text, p_data jsonb, p_version int, p_note text, p_name text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare r text := coalesce((select public.hq_role()), 'none'); o public.hq_rules; c public.hq_rule_changes; a jsonb; who text := btrim(coalesce(p_name, '')); n text := btrim(coalesce(p_note, ''));
begin
  if p_side is null or p_side not in ('os', 'cs') or not (r = 'boss' or r = p_side) then raise exception '没有权限改这边的规则' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('add', 'edit', 'off', 'on') then raise exception '不认识这个动作' using errcode = '22023'; end if;
  if r = 'boss' then who := '老板'; elsif who = '' then raise exception '请写你的名字' using errcode = '22023'; elsif who ~* '老板|martin' then raise exception '名字请写你自己的' using errcode = '22023'; elsif n = '' then raise exception '请写为什么要改' using errcode = '22023'; end if;
  if p_action = 'add' then
    if p_rule is not null then raise exception '新增不用指定规则' using errcode = '22023'; end if;
  else
    select * into o from public.hq_rules where id = p_rule and side = p_side for update;
    if not found then raise exception '找不到这条规则' using errcode = 'P0002'; end if;
    if o.version is distinct from p_version then raise exception '这条规则刚刚被改过了，请重新打开再改' using errcode = '40001'; end if;
  end if;
  a := case when p_action in ('off', 'on') then jsonb_build_object('category', o.category, 'title', o.title, 'body', o.body, 'active', p_action = 'on')
    else jsonb_build_object('category', btrim(coalesce(p_data->>'category', '')), 'title', btrim(coalesce(p_data->>'title', '')), 'body', btrim(coalesce(p_data->>'body', '')), 'active', coalesce(o.active, true)) end;
  if a->>'category' = '' or a->>'title' = '' or a->>'body' = '' then raise exception '分类、标题、内容都要写' using errcode = '22023'; end if;
  if char_length(a->>'category') > 30 or char_length(a->>'title') > 80 or char_length(a->>'body') > 8000 then raise exception '写太长了：分类 30 字、标题 80 字、内容 8000 字以内' using errcode = '22023'; end if;
  if p_action <> 'add' and a = jsonb_build_object('category', o.category, 'title', o.title, 'body', o.body, 'active', o.active) then raise exception '跟现在的规则一样，没有改到' using errcode = '22023'; end if;
  if r <> 'boss' and p_rule is not null and exists (select 1 from public.hq_rule_changes x where x.rule_id = p_rule and x.status = 'pending') then raise exception '这条规则已经有一个修改在等老板批准' using errcode = '23505'; end if;
  if r <> 'boss' and (select count(*) from public.hq_rule_changes x where x.side = p_side and x.status = 'pending') >= 50 then raise exception '等批准的太多了，请先等老板处理' using errcode = '54000'; end if;
  insert into public.hq_rule_changes (rule_id, side, action, before, after, base_version, note, by_role, by_account, by_name)
    values (p_rule, p_side, p_action, case when p_action = 'add' then null else jsonb_build_object('category', o.category, 'title', o.title, 'body', o.body, 'active', o.active) end, a, o.version, n, r, auth.jwt() -> 'app_metadata' ->> 'account', who) returning * into c;
  if r = 'boss' then update public.hq_rule_changes set rule_id = public.hq_rule_apply(c), status = 'approved', decided_at = now() where id = c.id returning * into c; end if;
  return jsonb_build_object('id', c.id, 'status', c.status);
end $$;

-- 老板批准或不批准
create function public.hq_rule_decide(p_change bigint, p_ok boolean, p_note text) returns text language plpgsql security definer set search_path to '' as $$
declare c public.hq_rule_changes;
begin
  if coalesce((select public.hq_role()), '') <> 'boss' then raise exception '只有老板可以批准' using errcode = '42501'; end if;
  if p_ok is null then raise exception '请选批准或不批准' using errcode = '22023'; end if;
  select * into c from public.hq_rule_changes where id = p_change for update;
  if not found then raise exception '找不到这个申请' using errcode = 'P0002'; end if;
  if c.status <> 'pending' then raise exception '这个申请已经处理过了' using errcode = '55000'; end if;
  update public.hq_rule_changes set rule_id = case when p_ok then public.hq_rule_apply(c) else c.rule_id end, status = case when p_ok then 'approved' else 'rejected' end, decided_at = now(), decided_note = btrim(coalesce(p_note, '')) where id = c.id returning * into c;
  return c.status;
end $$;

-- 同事收回自己那边还没处理的申请
create function public.hq_rule_withdraw(p_change bigint) returns text language plpgsql security definer set search_path to '' as $$
begin
  update public.hq_rule_changes set status = 'withdrawn', decided_at = now() where id = p_change and status = 'pending' and side = (select public.hq_role());
  if not found then raise exception '收不回：可能已经处理了' using errcode = '55000'; end if;
  return 'withdrawn';
end $$;

revoke execute on function public.hq_rule_changes_keep(), public.hq_rule_apply(public.hq_rule_changes), public.hq_rule_propose(text, bigint, text, jsonb, int, text, text), public.hq_rule_decide(bigint, boolean, text), public.hq_rule_withdraw(bigint) from public, anon, authenticated;
grant execute on function public.hq_rule_propose(text, bigint, text, jsonb, int, text, text), public.hq_rule_decide(bigint, boolean, text), public.hq_rule_withdraw(bigint) to authenticated;
