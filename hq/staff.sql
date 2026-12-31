-- 每位客服自己的登入户口（migration hq_staff_accounts，在 Supabase 上执行；要先有 mail/schema.sql）
-- 户口 ID 一开始＝客服名单（mail_agents）上的英文名字，全部小写，之后可以改（最后一段）；名单不写在网站里（仓库是公开的）。
-- 新户口、忘记密码重设：密码先是老板定的初始密码，角色是 new——每条权限规则都看 hq_role()，new 什么都读不到、做不了；
-- 第一次登入要自己设新密码（hq_first_password），角色才变成 os。7 天内没改就要老板再重设。

-- 公司给每位客服画的头像（hq/brand/ava/ 里的档名）
alter table public.mail_agents add column icon text check (icon in ('crane', 'rabbit', 'dragon', 'tiger', 'cat', 'deer'));

-- 自己的户口登入时是哪位客服；共用户口、老板是 null
create function public.hq_me() returns text language sql stable set search_path = '' as $$
  select case when auth.jwt() -> 'app_metadata' ->> 'role' = 'os' then nullif(auth.jwt() -> 'app_metadata' ->> 'name', '') end
$$;

-- 老板：开户口／重设成初始密码。回传户口 ID。
-- 公开仓库不写初始密码：套用到云端时把 <初始密码> 换成老板定的那个
create function public.hq_staff_make(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare acct text := lower(btrim(coalesce(p_name, ''))); v_name text; v_icon text; mail text; uid uuid; meta jsonb;
begin
  if coalesce((select public.hq_role()), '') <> 'boss' then raise exception '只有老板可以开户口' using errcode = '42501'; end if;
  select a.name, a.icon into v_name, v_icon from public.mail_agents a where lower(a.name) = acct and a.active;
  if v_name is null then raise exception '客服名单上没有这个人，或已经离职' using errcode = '22023'; end if;
  if acct !~ '^[a-z][a-z0-9]{1,29}$' then raise exception '户口 ID 用名字的小写英文，这个名字不是英文，开不了' using errcode = '22023'; end if;
  if exists (select 1 from public.hq_accounts h where h.account = acct) then raise exception '这个 ID 已经是公司户口' using errcode = '22023'; end if;
  if v_icon is null then   -- 新同事：给一个最少人用的
    select i into v_icon from unnest(array['crane', 'rabbit', 'dragon', 'tiger', 'cat', 'deer']) with ordinality x(i, n) order by (select count(*) from public.mail_agents g where g.icon = x.i and g.active), n limit 1;
    update public.mail_agents set icon = v_icon where name = v_name;
  end if;
  mail := acct || '@shuyi-hq.app';
  meta := jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'role', 'new', 'account', acct, 'name', v_name, 'icon', v_icon, 'until', extract(epoch from now() + interval '7 days')::bigint);
  perform set_config('hq.provisioning', '1', true);
  -- 认 app_metadata 的 account：email 本人可以自己改，那个改不了
  select u.id into uid from auth.users u where u.raw_app_meta_data ->> 'account' = acct or u.email = mail order by (u.raw_app_meta_data ->> 'account' = acct) desc nulls last limit 1 for update;
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail, extensions.crypt('<初始密码>', extensions.gen_salt('bf', 10)), now(), meta, '{}'::jsonb, now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true), 'email', now(), now(), now());
  else
    update auth.users set encrypted_password = extensions.crypt('<初始密码>', extensions.gen_salt('bf', 10)), raw_app_meta_data = meta, email = mail, banned_until = null, updated_at = now() where id = uid;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', mail) where user_id = uid and provider = 'email';
    delete from auth.sessions where user_id = uid;   -- 开着的都登出（已经发出去的凭证最多再有效 1 小时）
  end if;
  perform set_config('hq.provisioning', '', true);
  return acct;
end $$;

-- 第一次登入：自己设新密码，设好才开放。之后用新密码重新登入一次
create function public.hq_first_password(p_new text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u auth.users; p text := coalesce(p_new, '');
begin
  select * into u from auth.users where id = (auth.jwt() ->> 'sub')::uuid for update;
  if u.id is null or u.raw_app_meta_data ->> 'role' is distinct from 'new' or u.banned_until > now() then raise exception '这个户口不用改初始密码，请重新登入' using errcode = '42501'; end if;
  if coalesce((u.raw_app_meta_data ->> 'until')::bigint, 0) < extract(epoch from now()) then raise exception '初始密码已经过期，请老板重设一次' using errcode = '42501'; end if;
  if octet_length(p) > 72 then raise exception '新密码太长了，最多 72 个英文或数字' using errcode = '22023'; end if;
  if char_length(p) < 6 then raise exception '新密码最少 6 个字' using errcode = '22023'; end if;   -- 老板的规定：6 个字就好，用什么由客服自己决定
  update auth.users set encrypted_password = extensions.crypt(p, extensions.gen_salt('bf', 10)), raw_app_meta_data = (raw_app_meta_data - 'until') || jsonb_build_object('role', 'os'), updated_at = now() where id = u.id;
  delete from auth.sessions where user_id = u.id;   -- 用初始密码进来的全部登出
  return true;
end $$;

-- 登入以后自己改密码（migration hq_password_easy）：要先答对现在的密码；别的电脑登出，这台照旧
create function public.hq_change_password(p_old text, p_new text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u auth.users; p text := coalesce(p_new, '');
begin
  select * into u from auth.users where id = (auth.jwt() ->> 'sub')::uuid for update;
  if u.id is null or u.raw_app_meta_data ->> 'role' is distinct from 'os' or not (u.raw_app_meta_data ? 'name') or u.banned_until > now() then raise exception '这个户口不能在这里改密码，请找老板' using errcode = '42501'; end if;
  if octet_length(p) > 72 then raise exception '新密码太长了，最多 72 个英文或数字' using errcode = '22023'; end if;
  if char_length(p) < 6 then raise exception '新密码最少 6 个字' using errcode = '22023'; end if;
  if u.encrypted_password is distinct from extensions.crypt(coalesce(p_old, ''), u.encrypted_password) then
    perform pg_sleep(1);   -- 同一个户口一次只能试一个，不能拿来一直猜
    raise exception '现在的密码不对' using errcode = '22023';
  end if;
  update auth.users set encrypted_password = extensions.crypt(p, extensions.gen_salt('bf', 10)), updated_at = now() where id = u.id;
  delete from auth.sessions where user_id = u.id and id::text is distinct from auth.jwt() ->> 'session_id';
  return true;
end $$;
revoke execute on function public.hq_change_password(text, text) from public, anon;
grant execute on function public.hq_change_password(text, text) to authenticated;

-- 老板看每位客服的户口：none 还没开、new 还没改初始密码、late 初始密码过期、on 可以用、off 停用
create function public.hq_staff_list() returns table (name text, account text, state text, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce((select public.hq_role()), '') <> 'boss' then raise exception '只有老板可以看' using errcode = '42501'; end if;
  return query select a.name, lower(a.name), case when u.id is null then 'none' when u.banned_until > now() then 'off' when u.raw_app_meta_data ->> 'role' <> 'new' then 'on'
      when (u.raw_app_meta_data ->> 'until')::bigint < extract(epoch from now()) then 'late' else 'new' end, u.last_sign_in_at
    from public.mail_agents a left join auth.users u on u.raw_app_meta_data ->> 'account' = lower(a.name) and u.raw_app_meta_data ->> 'role' in ('new', 'os') order by a.sort, a.id;
end $$;
revoke execute on function public.hq_me(), public.hq_staff_make(text), public.hq_first_password(text), public.hq_staff_list() from public, anon;
grant execute on function public.hq_me(), public.hq_staff_make(text), public.hq_first_password(text), public.hq_staff_list() to authenticated;

-- 离职：马上不能再登入，开着的也登出（已经发出去的凭证最多再用 1 小时）；恢复：放行（密码还是原来的）
create function public.hq_staff_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select u.id into v from auth.users u where u.raw_app_meta_data ->> 'account' = lower(new.name) and u.raw_app_meta_data ->> 'role' in ('new', 'os');   -- 只管客服的户口：同名的老板、国内户口不会被停
  if v is not null then
    update auth.users set banned_until = case when new.active then null else now() + interval '100 years' end where id = v;
    if not new.active then delete from auth.sessions where user_id = v; end if;
  end if;
  return new;
end $$;
revoke execute on function public.hq_staff_follow() from public, anon, authenticated;
create trigger mail_agents_account after update of active on public.mail_agents for each row when (old.active is distinct from new.active) execute function public.hq_staff_follow();

-- 邮件工单跟着登入的客服：谁写的、谁改的一律记登入的那位，网页送别的名字来也没用。参数是记名字的栏位
create function public.mail_stamp_me() returns trigger
language plpgsql set search_path = '' as $$
declare v text := public.hq_me(); c text := tg_argv[0];
begin
  if v is null or (tg_op = 'UPDATE' and tg_nargs < 2 and to_jsonb(new) ->> c is not distinct from to_jsonb(old) ->> c) then return new; end if;
  return jsonb_populate_record(new, jsonb_build_object(c, v));
end $$;
create trigger mail_me before insert or update on public.mail_outbox for each row execute function public.mail_stamp_me('agent');
create trigger mail_me before insert on public.mail_notes for each row execute function public.mail_stamp_me('agent');
create trigger mail_me_edit before update on public.mail_notes for each row when (old.body is distinct from new.body or old.edited_by is distinct from new.edited_by) execute function public.mail_stamp_me('edited_by', 'always');
create trigger mail_me before insert or update on public.mail_links for each row execute function public.mail_stamp_me('agent');
create trigger mail_me before update on public.mail_messages for each row execute function public.mail_stamp_me('agent');   -- 登记直接在 Gmail 回的信是谁回的
create trigger mail_me before insert on public.mail_transfers for each row execute function public.mail_stamp_me('by_agent');
create trigger mail_me before insert or update on public.mail_blocked for each row execute function public.mail_stamp_me('agent');
create trigger mail_me before insert or update on public.mail_centers for each row execute function public.mail_stamp_me('added_by');
create trigger mail_me before insert or update on public.mail_templates for each row execute function public.mail_stamp_me('updated_by');
create trigger mail_me before insert or update on public.mail_settings for each row execute function public.mail_stamp_me('agent');
create trigger mail_me before insert on public.hq_rule_changes for each row execute function public.mail_stamp_me('by_name');   -- 规则中心的申请也一样

-- 组长（lead）：能改「设定」，也能分派工单。能分派（can_assign）：只多了把工单指派给任何一位客服。都由老板指定，上线时用 SQL 设
alter table public.mail_agents add column lead boolean not null default false, add column can_assign boolean not null default false;
create function public.hq_lead() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select public.hq_role()), '') = 'boss' or exists (select 1 from public.mail_agents a where a.name = public.hq_me() and a.lead and a.active)
$$;
create function public.hq_can_assign() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select public.hq_role()), '') = 'boss' or exists (select 1 from public.mail_agents a where a.name = public.hq_me() and (a.lead or a.can_assign) and a.active)
$$;
revoke execute on function public.hq_lead(), public.hq_can_assign() from public, anon;
grant execute on function public.hq_lead(), public.hq_can_assign() to authenticated;

-- 负责人：客服只能把工单变成自己的；给别人要用「转交」（会留纪录、对方会收到提醒）。能分派的不限
create function public.mail_assign_me() returns trigger
language plpgsql set search_path = '' as $$
declare v text := public.hq_me();
begin
  if v is null or coalesce(current_setting('mail.passing', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then new.assignee := v; return new; end if;
  if new.assignee is distinct from old.assignee and new.assignee is distinct from v and not (select public.hq_can_assign()) then raise exception '只能由你自己（%）负责；要交给同事请按「转交」', v using errcode = '42501'; end if;
  if new.assignee is distinct from old.assignee and new.assignee is not null and not exists (select 1 from public.mail_agents a where a.name = new.assignee and a.active) then raise exception '这位客服不在名单上，或已经停用' using errcode = '22023'; end if;
  return new;
end $$;
create trigger mail_assign_me before insert or update of assignee on public.mail_tickets for each row execute function public.mail_assign_me();

-- 跟 mail/schema.sql 同一份，只多了：转交时放行换负责人；一般客服只能转交自己负责的；「看到了」只能记自己的
create or replace function public.mail_ticket_transfer(p_ticket bigint, p_to text, p_agent text, p_note text, p_was text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare t public.mail_tickets; v_by text; v bigint; v_role text := coalesce((select public.hq_role()), '');
begin
  if v_role not in ('boss', 'os') then raise exception '没有权限转交工单' using errcode = '42501'; end if;
  select a.name into v_by from public.mail_agents a where a.name = p_agent and a.active;
  if v_by is null and v_role <> 'boss' then raise exception '请先在右上角「我是」选你是哪位客服，同事才知道是谁转的' using errcode = '22023'; end if;
  if not exists (select 1 from public.mail_agents a where a.name = p_to and a.active) then raise exception '这位客服不在名单上，或已经停用' using errcode = '22023'; end if;
  if length(coalesce(p_note, '')) > 500 then raise exception '交代的话太长，最多 500 个字' using errcode = '22023'; end if;
  select * into t from public.mail_tickets where id = p_ticket for update;
  if t.id is null then raise exception '找不到这张工单' using errcode = '22023'; end if;
  if t.status in ('done', 'closed') then raise exception '这张工单已经结束了，不用转交。要继续处理请先重新开单' using errcode = '22023'; end if;
  if public.hq_me() is not null and t.assignee is distinct from public.hq_me() and not (select public.hq_can_assign()) then raise exception '这张不是你负责的，不能转给别人。请找组长或老板指派' using errcode = '42501'; end if;
  if t.assignee = p_to then raise exception '这张已经是 % 负责了', p_to using errcode = '22023'; end if;
  if t.assignee is distinct from nullif(p_was, '') then raise exception '负责人刚刚换成了 %，请看过再决定要不要转', coalesce(t.assignee, '未指派') using errcode = '22023'; end if;
  perform set_config('mail.passing', '1', true);
  update public.mail_tickets set assignee = p_to where id = t.id;
  perform set_config('mail.passing', '', true);
  insert into public.mail_transfers (ticket_id, from_agent, to_agent, by_agent, note) values (t.id, t.assignee, p_to, v_by, btrim(coalesce(p_note, ''))) returning id into v;
  return v;
end $$;

-- 批次指派：整批一次做完。每张各自算，没成的回传是哪张、为什么：[{id, why}]；权限、提醒都跟单张一样
create function public.mail_transfer_many(p_ids bigint[], p_to text, p_agent text, p_was text[]) returns jsonb
language plpgsql set search_path = '' as $$
declare bad jsonb := '[]'::jsonb;
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 500 or cardinality(p_ids) is distinct from cardinality(p_was) then raise exception '一次要选 1 到 500 张' using errcode = '22023'; end if;
  for i in 1 .. cardinality(p_ids) loop
    begin perform public.mail_ticket_transfer(p_ids[i], p_to, p_agent, '', p_was[i]);
    exception when others then bad := bad || jsonb_build_object('id', p_ids[i], 'why', sqlerrm); end;
  end loop;
  return bad;
end $$;
revoke execute on function public.mail_transfer_many(bigint[], text, text, text[]) from public, anon;
grant execute on function public.mail_transfer_many(bigint[], text, text, text[]) to authenticated;

create or replace function public.mail_transfer_seen(p_ids bigint[], p_agent text) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限' using errcode = '42501'; end if;
  update public.mail_transfers set seen_at = now() where id = any (p_ids) and to_agent = coalesce((select public.hq_me()), p_agent) and seen_at is null;
  get diagnostics n = row_count; return n;
end $$;

-- 邮件工单的「设定」（模版、服务类型、AI 开关、客服名单）只有老板和组长能改，其他客服只能看
create policy lead_add on public.mail_templates as restrictive for insert to authenticated with check ((select public.hq_lead()));
create policy lead_edit on public.mail_templates as restrictive for update to authenticated using ((select public.hq_lead()));
create policy lead_add on public.mail_categories as restrictive for insert to authenticated with check ((select public.hq_lead()));
create policy lead_edit on public.mail_categories as restrictive for update to authenticated using ((select public.hq_lead()));
create policy lead_edit on public.mail_settings as restrictive for update to authenticated using ((select public.hq_lead()));

-- 跟云端原本的同一份，只把「老板、海外客服都能做」改成老板和组长
create or replace function public.mail_agent_add(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := btrim(coalesce(p_name, ''));
begin
  if not (select public.hq_lead()) then raise exception '设定只有老板和组长能改' using errcode = '42501'; end if;
  if length(v) not between 1 and 30 then raise exception '名字要 1 到 30 个字' using errcode = '22023'; end if;
  if exists (select 1 from public.mail_agents a where lower(a.name) = lower(v)) then
    update public.mail_agents set active = true where lower(name) = lower(v);   -- 以前有过：恢复
  else
    insert into public.mail_agents (name, sort) values (v, coalesce((select max(sort) from public.mail_agents), 0) + 1);
  end if;
end $$;
create or replace function public.mail_agent_leave(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t record; pick text; moved int := 0; got jsonb := '{}'::jsonb;
begin
  if not (select public.hq_lead()) then raise exception '设定只有老板和组长能改' using errcode = '42501'; end if;
  if p_name = public.hq_me() then raise exception '不能把自己设成离职，请找老板' using errcode = '22023'; end if;   -- 不然会把自己关在外面
  update public.mail_agents set active = false where name = p_name and active;
  if not found then raise exception '找不到这位使用中的客服' using errcode = '22023'; end if;
  perform set_config('mail.keep_updated', '1', true);
  perform set_config('mail.passing', '1', true);   -- 组长按离职：放行把工单分给别人
  for t in select id from public.mail_tickets where assignee = p_name and status in ('new', 'waiting', 'doing') order by updated_at for update loop
    select a.name into pick from public.mail_agents a
      where a.active order by (select count(*) from public.mail_tickets x where x.assignee = a.name and x.status in ('new', 'waiting', 'doing')), a.sort, a.id limit 1;
    update public.mail_tickets set assignee = pick where id = t.id;   -- 没有其他使用中的同事：pick 是 null，变未指派
    moved := moved + 1;
    got := jsonb_set(got, array[coalesce(pick, '（未指派）')], to_jsonb(coalesce((got ->> coalesce(pick, '（未指派）'))::int, 0) + 1));
  end loop;
  perform set_config('mail.passing', '', true);
  perform set_config('mail.keep_updated', '', true);
  return jsonb_build_object('moved', moved, 'to', got);
end $$;
create or replace function public.mail_reclassify() returns integer
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not (select public.hq_lead()) then raise exception '设定只有老板和组长能改' using errcode = '42501'; end if;
  perform set_config('mail.keep_updated', '1', true);
  update public.mail_tickets t set category = g.c
    from (select x.id, public.mail_guess_category(x.subject || ' ' || x.snippet) c from public.mail_tickets x
          where x.category = '' and x.status in ('new', 'waiting', 'doing')) g
    where t.id = g.id and g.c <> '';
  get diagnostics n = row_count;
  perform set_config('mail.keep_updated', '', true);
  return n;
end $$;
revoke execute on function public.mail_agent_add(text), public.mail_agent_leave(text), public.mail_reclassify() from public, anon;
grant execute on function public.mail_agent_add(text), public.mail_agent_leave(text), public.mail_reclassify() to authenticated;

-- ═══ 2027-01：老板和组长可以改客服的名称、登入 ID、密码（migration hq_staff_edit） ═══
-- 名称和登入 ID 从此可以不一样：户口一律用 app_metadata 的 name 对名单，不再用 lower(name)

-- 谁动过谁的户口，只有老板看得到；不记密码
create table public.hq_staff_log (id bigint generated always as identity primary key, at timestamptz not null default now(), by_name text not null, who text not null, what text not null);
alter table public.hq_staff_log enable row level security;
revoke all on public.hq_staff_log from anon, authenticated;
grant select on public.hq_staff_log to authenticated;
create policy boss_read on public.hq_staff_log for select to authenticated using ((select public.hq_role()) = 'boss');

-- 名称不能冒充老板（纪录里没有名字的就是老板），也不能有看不见的字（画面上会跟别人一模一样）
create function public.hq_name_check(p text) returns void language plpgsql immutable set search_path = '' as $$
begin
  if length(p) not between 1 and 20 then raise exception '名称要 1 到 20 个字' using errcode = '22023'; end if;
  if p = '老板' or p ~ '[[:cntrl:]\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]' then raise exception '这个名称不能用，请换一个' using errcode = '22023'; end if;
end $$;
revoke execute on function public.hq_name_check(text) from public, anon, authenticated;

-- 读户口现在的名字：刚改名的人，手上旧凭证写的还是旧名字（最多 1 小时）
create or replace function public.hq_me() returns text language sql stable security definer set search_path = '' as $$
  select case when auth.jwt() -> 'app_metadata' ->> 'role' = 'os' then coalesce(
    (select nullif(u.raw_app_meta_data ->> 'name', '') from auth.users u where u.id = (auth.jwt() ->> 'sub')::uuid), nullif(auth.jwt() -> 'app_metadata' ->> 'name', '')) end
$$;

-- 跟上面同一份，只多了：改名、离职分单时（mail.passing）不要把别人的纪录盖成操作的人
create or replace function public.mail_stamp_me() returns trigger
language plpgsql set search_path = '' as $$
declare v text := public.hq_me(); c text := tg_argv[0];
begin
  if v is null or coalesce(current_setting('mail.passing', true), '') = '1' or (tg_op = 'UPDATE' and tg_nargs < 2 and to_jsonb(new) ->> c is not distinct from to_jsonb(old) ->> c) then return new; end if;
  return jsonb_populate_record(new, jsonb_build_object(c, v));
end $$;

create or replace function public.hq_staff_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select u.id into v from auth.users u where u.raw_app_meta_data ->> 'name' = new.name and u.raw_app_meta_data ->> 'role' in ('new', 'os');   -- 只管客服的户口
  if v is not null then
    update auth.users set banned_until = case when new.active then null else now() + interval '100 years' end where id = v;
    if not new.active then delete from auth.sessions where user_id = v; end if;
  end if;
  return new;
end $$;

create or replace function public.hq_staff_list() returns table (name text, account text, state text, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.hq_lead()) then raise exception '只有老板和组长可以看' using errcode = '42501'; end if;
  return query select a.name, coalesce(u.raw_app_meta_data ->> 'account', lower(a.name)), case when u.id is null then 'none' when u.banned_until > now() then 'off' when u.raw_app_meta_data ->> 'role' <> 'new' then 'on'
      when (u.raw_app_meta_data ->> 'until')::bigint < extract(epoch from now()) then 'late' else 'new' end, u.last_sign_in_at
    from public.mail_agents a left join auth.users u on u.raw_app_meta_data ->> 'name' = a.name and u.raw_app_meta_data ->> 'role' in ('new', 'os') order by a.sort, a.id;
end $$;

-- 开户口／重设成初始密码：组长也可以，但组长的户口只有老板能动
create or replace function public.hq_staff_make(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare a public.mail_agents; acct text; v_icon text; mail text; uid uuid; meta jsonb;
begin
  if not (select public.hq_lead()) then raise exception '只有老板和组长可以开户口' using errcode = '42501'; end if;
  select * into a from public.mail_agents x where lower(x.name) = lower(btrim(coalesce(p_name, ''))) and x.active for update;
  if a.id is null then raise exception '客服名单上没有这个人，或已经离职' using errcode = '22023'; end if;
  if a.lead and (select public.hq_role()) is distinct from 'boss' then raise exception '组长的户口只有老板能重设' using errcode = '42501'; end if;
  select u.id, u.raw_app_meta_data ->> 'account' into uid, acct from auth.users u where u.raw_app_meta_data ->> 'name' = a.name and u.raw_app_meta_data ->> 'role' in ('new', 'os') for update;
  acct := coalesce(acct, lower(a.name)); mail := acct || '@shuyi-hq.app';
  if acct !~ '^[a-z][a-z0-9]{1,29}$' then raise exception '户口 ID 用名字的小写英文，这个名字不是英文，开不了' using errcode = '22023'; end if;
  -- 认 app_metadata 的 account：email 本人可以自己改，那个改不了
  if exists (select 1 from public.hq_accounts h where h.account = acct) or exists (select 1 from auth.users u where (u.raw_app_meta_data ->> 'account' = acct or u.email = mail) and u.id is distinct from uid) then
    raise exception '登入 ID「%」已经有人用了', acct using errcode = '22023'; end if;
  v_icon := a.icon;
  if v_icon is null then   -- 新同事：给一个最少人用的
    select i into v_icon from unnest(array['crane', 'rabbit', 'dragon', 'tiger', 'cat', 'deer']) with ordinality x(i, n) order by (select count(*) from public.mail_agents g where g.icon = x.i and g.active), n limit 1;
    update public.mail_agents set icon = v_icon where id = a.id;
  end if;
  meta := jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'role', 'new', 'account', acct, 'name', a.name, 'icon', v_icon, 'until', extract(epoch from now() + interval '7 days')::bigint);
  perform set_config('hq.provisioning', '1', true);
  if uid is null then
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', mail, extensions.crypt('<初始密码>', extensions.gen_salt('bf', 10)), now(), meta, '{}'::jsonb, now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', mail, 'email_verified', true), 'email', now(), now(), now());
  else
    update auth.users set encrypted_password = extensions.crypt('<初始密码>', extensions.gen_salt('bf', 10)), raw_app_meta_data = meta, email = mail, banned_until = null, updated_at = now() where id = uid;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', mail) where user_id = uid and provider = 'email';
    delete from auth.sessions where user_id = uid;   -- 开着的都登出（已经发出去的凭证最多再有效 1 小时）
  end if;
  perform set_config('hq.provisioning', '', true);
  insert into public.hq_staff_log (by_name, who, what) values (coalesce(public.hq_me(), '老板'), a.name, '开户口／重设成初始密码');
  return acct;
end $$;

-- 改名称、登入 ID、密码（p_password 空的＝不改）。p_was_* 是打开窗口时看到的：对不上就是别人刚改过，不能盖回去。改名：工单、备注、寄出的信一起换新名字，不用重新登入；改密码：开着的都登出
create function public.hq_staff_edit(p_id bigint, p_name text, p_account text, p_password text, p_was_name text, p_was_account text) returns text
language plpgsql security definer set search_path = '' as $$
declare a public.mail_agents; u auth.users; v text := btrim(coalesce(p_name, '')); acct text := lower(btrim(coalesce(p_account, ''))); p text := coalesce(p_password, ''); boss boolean := coalesce((select public.hq_role()), '') = 'boss'; me text := public.hq_me(); what text[] := '{}';
begin
  if not (select public.hq_lead()) then raise exception '只有老板和组长可以改客服的户口' using errcode = '42501'; end if;
  select * into a from public.mail_agents where id = p_id for update;
  if a.id is null then raise exception '客服名单上没有这个人' using errcode = '22023'; end if;
  if a.name is distinct from p_was_name then raise exception '刚刚有人改过他的名称（现在是 %），请关掉重新打开再改', a.name using errcode = '22023'; end if;
  if a.lead and not boss and a.name is distinct from me then raise exception '组长的户口只有老板能改' using errcode = '42501'; end if;
  perform public.hq_name_check(v);
  if exists (select 1 from public.mail_agents x where lower(x.name) = lower(v) and x.id <> a.id)
     or (v <> a.name and exists (select 1 from auth.users x where x.raw_app_meta_data ->> 'name' = v and x.raw_app_meta_data ->> 'role' in ('new', 'os'))) then raise exception '已经有客服叫「%」了', v using errcode = '22023'; end if;
  select * into u from auth.users x where x.raw_app_meta_data ->> 'name' = a.name and x.raw_app_meta_data ->> 'role' in ('new', 'os') for update;
  if u.id is null and (acct <> '' or p <> '') then raise exception '他还没有户口，请先按「开户口」' using errcode = '22023'; end if;
  if coalesce(u.raw_app_meta_data ->> 'account', '') <> coalesce(p_was_account, '') then raise exception '刚刚有人改过他的登入 ID（现在是 %），请关掉重新打开再改', coalesce(u.raw_app_meta_data ->> 'account', '没有户口') using errcode = '22023'; end if;
  if u.id is not null and acct is distinct from u.raw_app_meta_data ->> 'account' then
    if acct !~ '^[a-z][a-z0-9]{1,29}$' then raise exception '登入 ID 要 2 到 30 个英文字母或数字，第一个要是字母' using errcode = '22023'; end if;
    if exists (select 1 from public.hq_accounts h where h.account = acct) or exists (select 1 from auth.users x where (x.raw_app_meta_data ->> 'account' = acct or x.email = acct || '@shuyi-hq.app') and x.id <> u.id) then
      raise exception '登入 ID「%」已经有人用了', acct using errcode = '22023'; end if;
    what := what || format('登入 ID %s → %s', u.raw_app_meta_data ->> 'account', acct);
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', acct || '@shuyi-hq.app') where user_id = u.id and provider = 'email';
  end if;
  if p <> '' then
    if a.name = me then raise exception '自己的密码请按右上角头像的「修改密码」' using errcode = '42501'; end if;   -- 要先答对现在的密码
    if octet_length(p) > 72 then raise exception '新密码太长了，最多 72 个英文或数字' using errcode = '22023'; end if;
    if char_length(p) < 6 then raise exception '新密码最少 6 个字' using errcode = '22023'; end if;
    what := what || '换密码'::text;
    delete from auth.sessions where user_id = u.id;
  end if;
  if v <> a.name then
    what := what || format('名称 %s → %s', a.name, v);
    perform set_config('mail.passing', '1', true); perform set_config('mail.keep_updated', '1', true);
    update public.mail_agents set name = v where id = a.id;   -- 备注、信、连接、转交有外键，会跟着改
    update public.mail_tickets set assignee = v where assignee = a.name;
    update public.mail_outbox set agent = v where agent = a.name;
    update public.mail_transfers set from_agent = v where from_agent = a.name;
    update public.mail_blocked set agent = v where agent = a.name;
    update public.mail_centers set added_by = v where added_by = a.name;
    perform set_config('mail.passing', '', true); perform set_config('mail.keep_updated', '', true);
  end if;
  if cardinality(what) = 0 then return ''; end if;
  if u.id is not null then
    update auth.users set email = acct || '@shuyi-hq.app', updated_at = now(),
      encrypted_password = case when p = '' then encrypted_password else extensions.crypt(p, extensions.gen_salt('bf', 10)) end,
      raw_app_meta_data = case when p = '' then raw_app_meta_data else (raw_app_meta_data - 'until') || '{"role":"os"}' end || jsonb_build_object('name', v, 'account', acct) where id = u.id;
  end if;
  insert into public.hq_staff_log (by_name, who, what) values (coalesce(me, '老板'), a.name, array_to_string(what, '；'));
  return array_to_string(what, '；');
exception when unique_violation then raise exception '这个名称或登入 ID 刚刚被别人用了，请换一个' using errcode = '22023';
end $$;
revoke execute on function public.hq_staff_edit(bigint, text, text, text, text, text) from public, anon;
grant execute on function public.hq_staff_edit(bigint, text, text, text, text, text) to authenticated;

-- 跟上面同一份，只多了：组长不能让另一位组长离职、恢复；名称检查
create or replace function public.mail_agent_add(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := btrim(coalesce(p_name, ''));
begin
  if not (select public.hq_lead()) then raise exception '设定只有老板和组长能改' using errcode = '42501'; end if;
  if (select public.hq_role()) is distinct from 'boss' and exists (select 1 from public.mail_agents a where lower(a.name) = lower(v) and a.lead) then raise exception '组长的户口只有老板能动' using errcode = '42501'; end if;
  perform public.hq_name_check(v);
  if exists (select 1 from public.mail_agents a where lower(a.name) = lower(v)) then
    update public.mail_agents set active = true where lower(name) = lower(v);   -- 以前有过：恢复
  else
    insert into public.mail_agents (name, sort) values (v, coalesce((select max(sort) from public.mail_agents), 0) + 1);
  end if;
end $$;
create or replace function public.mail_agent_leave(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t record; pick text; moved int := 0; got jsonb := '{}'::jsonb;
begin
  if not (select public.hq_lead()) then raise exception '设定只有老板和组长能改' using errcode = '42501'; end if;
  if p_name = public.hq_me() then raise exception '不能把自己设成离职，请找老板' using errcode = '22023'; end if;   -- 不然会把自己关在外面
  if (select public.hq_role()) is distinct from 'boss' and exists (select 1 from public.mail_agents a where lower(a.name) = lower(p_name) and a.lead) then raise exception '组长的户口只有老板能动' using errcode = '42501'; end if;
  update public.mail_agents set active = false where name = p_name and active;
  if not found then raise exception '找不到这位使用中的客服' using errcode = '22023'; end if;
  perform set_config('mail.keep_updated', '1', true);
  perform set_config('mail.passing', '1', true);   -- 组长按离职：放行把工单分给别人
  for t in select id from public.mail_tickets where assignee = p_name and status in ('new', 'waiting', 'doing') order by updated_at for update loop
    select a.name into pick from public.mail_agents a
      where a.active order by (select count(*) from public.mail_tickets x where x.assignee = a.name and x.status in ('new', 'waiting', 'doing')), a.sort, a.id limit 1;
    update public.mail_tickets set assignee = pick where id = t.id;   -- 没有其他使用中的同事：pick 是 null，变未指派
    moved := moved + 1;
    got := jsonb_set(got, array[coalesce(pick, '（未指派）')], to_jsonb(coalesce((got ->> coalesce(pick, '（未指派）'))::int, 0) + 1));
  end loop;
  perform set_config('mail.passing', '', true);
  perform set_config('mail.keep_updated', '', true);
  return jsonb_build_object('moved', moved, 'to', got);
end $$;
