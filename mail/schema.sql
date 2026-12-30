-- 邮件工单：Gmail（csshuyi5796）↔ 知行堂 handbook/mail/。云端 shuyi-hq 的结构，照这份建（migration mail_tickets）。
-- 海外客服（os）和老板（boss）看工单、改状态、排队寄信；真正收信寄信的是 Gmail 里的 Apps Script（mail/bridge.gs）。
-- Apps Script 只能透过 mail_bridge_* 三个函数进来，要带「桥接钥匙」：钥匙只在 Apps Script 里，云端只存它的 sha256。
-- 寄信对象只有两种：回信＝回给邮件串里来信的人；新信＝只能寄给 mail_centers 里登记的服务中心。

create table public.mail_centers (
  id bigint generated always as identity primary key,
  name text not null check (length(name) between 1 and 120),
  email text not null check (length(email) <= 200 and email ~ '^[^@[:space:]<>,;"]+@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$'),
  code text check (code is null or code ~ '^[A-Z][0-9]{3,12}$'),   -- 服务中心编号（例：A000000）
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- 同一个邮箱会管好几个编号，所以是「编号＋邮箱」不重复
create unique index mail_centers_code_email on public.mail_centers (upper(coalesce(code, '')), lower(email));

create table public.mail_templates (
  id bigint generated always as identity primary key,
  title text not null check (length(btrim(title, E' \n\r\t')) between 1 and 60),
  subject text not null,
  body text not null check (length(btrim(body, E' \n\r\t')) between 1 and 20000),
  sort int not null default 0,
  active boolean not null default true,
  kind text not null default 'notice' check (kind in ('notice', 'reply')),   -- notice＝通知服务中心的格式；reply＝回信给学员的模版
  updated_at timestamptz not null default now(),   -- 每次修改由触发器更新；网页也拿它防两个人同时改（后存的会被挡下）
  updated_by text check (updated_by is null or length(updated_by) <= 60)   -- 最后修改的客服（网页右上角选的，账号共用，只能当参考）
);
create function public.mail_templates_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger mail_templates_touch before update on public.mail_templates for each row execute function public.mail_templates_touch();

create table public.mail_tickets (
  id bigint generated always as identity primary key,
  thread_id text not null unique,                 -- Gmail 邮件串编号
  subject text not null default '',
  counterpart text not null default '',           -- 对方邮箱（来信的人；我们先寄的就是收件人）
  counterpart_name text not null default '',
  -- 待处理 new（还没人回）／处理中 doing（我们回了）／待回复 waiting（学员又来信，等我们回）／已解决 done／已关闭 closed
  status text not null default 'new' constraint mail_tickets_status_check check (status in ('new', 'doing', 'waiting', 'done', 'closed')),
  assignee text check (assignee is null or length(assignee) <= 60),
  unread boolean not null default true,
  last_at timestamptz not null default now(),       -- 最后一封信的时间
  created_at timestamptz not null default now(),
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  category text not null default '' check (length(category) <= 20),   -- 服务类型（mail_categories 的名称；空白＝未分类）
  source text not null default 'email' check (source in ('email', 'manual')),   -- manual：客服手动建的（电话、WhatsApp），没有邮件串，不能回信
  snippet text not null default '' check (length(snippet) <= 200),    -- 最新一封信（或手动工单说明）的开头，列表用
  updated_at timestamptz not null default now(),    -- 最后有动静（来信、回信、改状态、备注）
  first_reply_at timestamptz,                       -- 第一次回信寄出：算回应时间
  solved_at timestamptz                             -- 变成已解决／已关闭的时间：算解决时间
);
create index mail_tickets_list on public.mail_tickets (status, last_at desc);

create table public.mail_messages (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.mail_tickets(id) on delete cascade,
  gmail_id text not null unique,
  direction text not null check (direction in ('in', 'out')),
  from_addr text not null default '',
  to_addr text not null default '',
  body text not null default '',
  sent_at timestamptz not null,
  files smallint not null default 0 check (files between 0 and 20),  -- 附件数（桥回报，签名档小图不算）
  files_closed boolean not null default false                         -- 桥说附件处理完了，之后收信不会再把附件数改回去
);
create index mail_messages_ticket on public.mail_messages (ticket_id, sent_at);
create index mail_messages_files_open on public.mail_messages (id) where files > 0 and not files_closed;

-- 邮件附件：桥一个一个传上来（每个最多 5 MB；全部合计最多 200 MB、同一个寄件人一天最多 50 MB、90 天后清掉内容）。
-- 太大、传不上来的只记档名和原因（note），请人到 Gmail 下载
create table public.mail_files (
  id bigint generated always as identity primary key,
  message_id bigint not null references public.mail_messages(id) on delete cascade,
  idx smallint not null check (idx between 0 and 19),
  name text not null check (length(name) between 1 and 200),
  mime text not null default 'application/octet-stream' check (length(mime) <= 101),
  size int not null check (size >= 0),
  data bytea check (data is null or octet_length(data) <= 5242880),
  note text check (length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (message_id, idx)
);

-- 通知服务中心（handbook/notice/）：同一份内容和附件一次寄给几个服务中心，每个中心一封、称呼页面先填好。
-- 寄出去不开工单；对方回信才会变工单。附件内容等这份通知全部寄完（没有排队、寄出中的）就清掉，只留档名
-- 服务类型（分类管理）：keywords 用逗号分开，新工单的主旨和第一封信有这些字就自动归这一类（客服可以改）
create table public.mail_categories (
  id bigint generated always as identity primary key,
  name text not null unique check (length(name) between 1 and 20),
  keywords text not null default '' check (length(keywords) <= 500),
  sort int not null default 0,
  active boolean not null default true
);
insert into public.mail_categories (name, keywords, sort) values
  ('订单查询', '订单,发货,寄出,快递,物流,order,shipping,tracking,delivery', 1),
  ('付款财务', '付款,转账,汇款,收据,发票,退款,payment,transfer,receipt,invoice,refund', 2),
  ('课程申请', '课程,报名,上课,课堂,course,class,enrol,enroll,registration', 3),
  ('业务申请', '申请,邀约人,更换,代理,application,apply,agent', 4),
  ('系统问题', '系统,无法,错误,登入,登录,打不开,error,login,bug,cannot', 5),
  ('文件补充', '文件,附件,表格,补充,签署,document,form,attachment', 6);

-- 内部备注：只有同事看得到，不会寄给学员
create table public.mail_notes (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.mail_tickets(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 5000),
  created_by text not null default split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1),
  agent text,   -- 大家共用一个账号：写备注的是哪位客服（网页右上角选的）；只能是客服名单上的人（外键在 mail_agents 之后加）
  created_at timestamptz not null default now()
);
create index mail_notes_ticket on public.mail_notes (ticket_id, id);

create table public.mail_notices (
  id bigint generated always as identity primary key,
  subject text not null check (length(subject) between 1 and 250),
  centers int not null check (centers between 1 and 30),
  created_by text not null default split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1),
  created_at timestamptz not null default now()
);
create table public.mail_notice_files (
  id bigint generated always as identity primary key,
  notice_id bigint not null references public.mail_notices(id) on delete cascade,
  idx smallint not null check (idx between 0 and 4),
  name text not null check (length(name) between 1 and 200 and name !~ '[[:cntrl:]/\\]' and name !~ E'[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]'),
  mime text not null check (length(mime) between 1 and 101),
  size int not null check (size between 1 and 10485760),
  data bytea,
  unique (notice_id, idx)
);

create table public.mail_outbox (
  id bigint generated always as identity primary key,
  kind text not null constraint mail_outbox_kind_check check (kind in ('reply', 'new', 'notice')),
  ticket_id bigint references public.mail_tickets(id) on delete set null,
  center_id bigint references public.mail_centers(id),
  subject text not null default '' check (length(subject) <= 250) constraint mail_outbox_subject_line check (subject !~ '[\r\n]'),
  body text not null check (length(body) between 1 and 20000),
  status text not null default 'queued' constraint mail_outbox_status_check check (status in ('queued', 'sending', 'sent', 'failed', 'cancelled')),   -- cancelled：排队中取消，或没寄出的按「知道了」
  error text,
  created_by text not null default split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1),
  created_at timestamptz not null default now(),
  picked_at timestamptz,
  sent_at timestamptz,
  notice_id bigint references public.mail_notices(id),
  constraint mail_outbox_check check ((kind = 'reply' and center_id is null) or (kind = 'new' and center_id is not null)
    or (kind = 'notice' and center_id is not null and notice_id is not null))
);
create index mail_outbox_queue on public.mail_outbox (status, id);
create index mail_outbox_ticket on public.mail_outbox (ticket_id);
create index mail_outbox_notice on public.mail_outbox (notice_id);

-- 桥接钥匙的指纹（只有一行）。没有任何权限规则：只有下面的函数读得到
create table public.mail_bridge (
  id int primary key default 1 check (id = 1),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  me text,
  last_seen timestamptz,
  skipped int not null default 0,       -- 没开工单的系统信（no-reply 等）累计封数，页面上看得到
  last_skipped_from text,
  last_skipped_at timestamptz,
  web_url text check (web_url is null or web_url ~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]{20,200}/exec$'),  -- 页面「立即同步」叫的 Apps Script 网址
  notice_pull_at timestamptz,   -- 新版桥（会寄通知）最后来拿信的时间；页面靠它看出桥还是旧版
  quick boolean not null default false,   -- 桥会不会「快看一次」（bridge.gs 的 quick）
  poke_at timestamptz                     -- 页面最后一次叫它快看的时间：全部人合起来约 15 秒才叫一次
);

alter table public.mail_centers enable row level security;
alter table public.mail_templates enable row level security;
alter table public.mail_tickets enable row level security;
alter table public.mail_messages enable row level security;
alter table public.mail_outbox enable row level security;
alter table public.mail_bridge enable row level security;

-- 表的权限：先全部收回，再只开需要的（列级）。真正挡人的是下面的 RLS
revoke all on public.mail_centers, public.mail_templates, public.mail_tickets, public.mail_messages, public.mail_outbox, public.mail_bridge from anon, authenticated;
grant select, insert, update, delete on public.mail_centers, public.mail_templates to authenticated;
grant select on public.mail_tickets, public.mail_messages, public.mail_outbox to authenticated;
grant update (status, assignee, unread, priority, category) on public.mail_tickets to authenticated;
grant insert (kind, ticket_id, center_id, subject, body) on public.mail_outbox to authenticated;
grant update (status) on public.mail_outbox to authenticated;
revoke usage, select, update on sequence public.mail_centers_id_seq, public.mail_templates_id_seq, public.mail_tickets_id_seq,
  public.mail_messages_id_seq, public.mail_outbox_id_seq from anon, authenticated;

create policy mail_centers_read on public.mail_centers for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create policy mail_centers_boss on public.mail_centers for all to authenticated using ((select public.hq_role()) = 'boss') with check ((select public.hq_role()) = 'boss');
create policy mail_templates_read on public.mail_templates for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create policy mail_templates_boss on public.mail_templates for all to authenticated using ((select public.hq_role()) = 'boss') with check ((select public.hq_role()) = 'boss');
-- 回信模版（kind=reply）海外客服可以自己新增、修改、停用（不能删、不能碰通知服务中心的格式）
create policy mail_templates_os_add on public.mail_templates for insert to authenticated with check ((select public.hq_role()) = 'os' and kind = 'reply');
create policy mail_templates_os_edit on public.mail_templates for update to authenticated using ((select public.hq_role()) = 'os' and kind = 'reply') with check ((select public.hq_role()) = 'os' and kind = 'reply');
create policy mail_tickets_read on public.mail_tickets for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create policy mail_tickets_edit on public.mail_tickets for update to authenticated using ((select public.hq_role()) in ('boss', 'os')) with check ((select public.hq_role()) in ('boss', 'os'));
create policy mail_messages_read on public.mail_messages for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));

-- 服务类型：老板、海外客服看；老板改。内部备注：老板、海外客服看和写（不能改、不能删）
alter table public.mail_categories enable row level security;
alter table public.mail_notes enable row level security;
revoke all on public.mail_categories, public.mail_notes from anon, authenticated;
grant select, insert, update, delete on public.mail_categories to authenticated;
grant select on public.mail_notes to authenticated;
grant insert (ticket_id, body, agent) on public.mail_notes to authenticated;
revoke usage, select, update on sequence public.mail_categories_id_seq, public.mail_notes_id_seq from anon, authenticated;
create policy mail_categories_read on public.mail_categories for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create policy mail_categories_boss on public.mail_categories for all to authenticated using ((select public.hq_role()) = 'boss') with check ((select public.hq_role()) = 'boss');
create policy mail_notes_read on public.mail_notes for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create policy mail_notes_write on public.mail_notes for insert to authenticated with check ((select public.hq_role()) in ('boss', 'os'));

-- 客服名单：海外客服大家共用一个账号，工单指派给「人」而不是账号。名单只在云端（不放进公开仓库），老板在「用户与权限」管理
create table public.mail_agents (
  id bigint generated always as identity primary key,
  name text not null unique check (length(name) between 1 and 30 and name = btrim(name)),
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.mail_agents enable row level security;
revoke all on public.mail_agents from anon, authenticated;
grant select, insert, update on public.mail_agents to authenticated;
revoke usage, select, update on sequence public.mail_agents_id_seq from anon, authenticated;
create policy mail_agents_read on public.mail_agents for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
alter table public.mail_notes add constraint mail_notes_agent_fk foreign key (agent) references public.mail_agents (name) on update cascade;
create policy mail_agents_boss on public.mail_agents for all to authenticated using ((select public.hq_role()) = 'boss') with check ((select public.hq_role()) = 'boss');

-- 工单有动静就记时间；变成已解决／已关闭记解决时间，重新打开就清掉
create function public.mail_tickets_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  -- 只是打开来看（标成已读）不算更新
  if coalesce(current_setting('mail.keep_updated', true), '') <> '1'
     and row(new.status, new.assignee, new.priority, new.category, new.last_at, new.subject) is distinct from
         row(old.status, old.assignee, old.priority, old.category, old.last_at, old.subject) then new.updated_at := now(); end if;
  if new.status in ('done', 'closed') and old.status not in ('done', 'closed') then new.solved_at := now();
  elsif new.status not in ('done', 'closed') then new.solved_at := null;
  end if;
  return new;
end $$;
revoke execute on function public.mail_tickets_touch() from public, anon, authenticated;
create trigger mail_tickets_touch before update on public.mail_tickets for each row execute function public.mail_tickets_touch();
create function public.mail_notes_touch() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.mail_tickets set updated_at = now() where id = new.ticket_id;
  return new;
end $$;
revoke execute on function public.mail_notes_touch() from public, anon, authenticated;
create trigger mail_notes_touch after insert on public.mail_notes for each row execute function public.mail_notes_touch();

-- 附件：清单可以读，档案内容不能直接读，要走 mail_file_get
alter table public.mail_files enable row level security;
revoke all on public.mail_files from anon, authenticated;
grant select (id, message_id, idx, name, mime, size, note, created_at) on public.mail_files to authenticated;
create policy mail_files_read on public.mail_files for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
revoke usage, select, update on sequence public.mail_files_id_seq from anon, authenticated;
-- 通知：只能看，不能直接写（要走 mail_notice_queue）；附件内容看不到
alter table public.mail_notices enable row level security;
alter table public.mail_notice_files enable row level security;
revoke all on public.mail_notices, public.mail_notice_files from anon, authenticated;
grant select on public.mail_notices to authenticated;
grant select (id, notice_id, idx, name, mime, size) on public.mail_notice_files to authenticated;
create policy mail_notices_read on public.mail_notices for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create policy mail_notice_files_read on public.mail_notice_files for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
revoke usage, select, update on sequence public.mail_notices_id_seq, public.mail_notice_files_id_seq from anon, authenticated;
create policy mail_outbox_read on public.mail_outbox for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
-- 排队寄信：回信要指定工单；新信只能寄给登记且启用的服务中心
create policy mail_outbox_queue on public.mail_outbox for insert to authenticated with check (
  (select public.hq_role()) in ('boss', 'os')
  and ((kind = 'reply' and exists (select 1 from public.mail_tickets t where t.id = ticket_id and t.source = 'email'))
    or (kind = 'new' and ticket_id is null and exists (select 1 from public.mail_centers c where c.id = center_id and c.active)))
);

-- 排队中的可以取消、没寄出的可以按「知道了」：只能改成 cancelled
create policy mail_outbox_cancel on public.mail_outbox for update to authenticated
  using ((select public.hq_role()) in ('boss', 'os') and status in ('queued', 'failed'))
  with check ((select public.hq_role()) in ('boss', 'os') and status = 'cancelled');

-- 防止排太多：每人一小时最多 40 封（通知另外算，在 mail_notice_queue）；同一封（同对象、同内容）还在排队就不再排
create function public.mail_outbox_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.kind <> 'notice' and (select count(*) from public.mail_outbox o where o.created_by = new.created_by and o.kind <> 'notice'
                                and o.created_at > now() - interval '1 hour') >= 40 then
    raise exception '一小时内排了太多封信，请稍后再寄' using errcode = '54000';
  end if;
  if exists (select 1 from public.mail_outbox o where o.status in ('queued', 'sending') and o.kind = new.kind and o.body = new.body
             and o.ticket_id is not distinct from new.ticket_id and o.center_id is not distinct from new.center_id) then
    raise exception '一样的内容刚刚已经送出，正在寄，不用再按一次' using errcode = '23505';
  end if;
  -- 现在几秒就寄出：断线以为没寄、再按一次，对方会收到两封。10 分钟内寄过同一封就挡（新邮件每次开新工单，照收件人、主旨比）
  if new.kind in ('reply', 'compose') and exists (select 1 from public.mail_outbox o where o.status in ('queued', 'sending', 'sent') and coalesce(o.sent_at, o.created_at) > now() - interval '10 minutes'
             and o.kind = new.kind and o.body = new.body and case when new.kind = 'reply' then o.ticket_id = new.ticket_id else o.to_addr = new.to_addr and o.subject = new.subject end
             and (select coalesce(string_agg(f.name || f.size, '|' order by f.idx), '') from public.mail_notice_files f where f.notice_id = o.notice_id)   -- 字一样、附件不同：是另一封
               = (select coalesce(string_agg(f.name || f.size, '|' order by f.idx), '') from public.mail_notice_files f where f.notice_id = new.notice_id)) then
    raise exception '一样的内容刚刚已经寄出了，不用再寄。真的要再寄一次，请改几个字，或等 10 分钟' using errcode = '23505';
  end if;
  return new;
end $$;
revoke execute on function public.mail_outbox_guard() from public, anon, authenticated;
create trigger mail_outbox_guard before insert on public.mail_outbox for each row execute function public.mail_outbox_guard();

-- 邮件地址：「名字 <a@b.c>」→ a@b.c（小写）
create function public.mail_addr(s text) returns text language sql immutable set search_path = '' as $$
  select lower(trim(coalesce(substring(s from '<([^<>]+)>'), split_part(coalesce(s, ''), ',', 1))))
$$;
create function public.mail_name(s text) returns text language sql immutable set search_path = '' as $$
  select left(trim(both ' "''' from coalesce(substring(s from '^([^<]*)<'), '')), 120)
$$;

-- 系统寄件网域（Google 帐号安全信可能有验证码，不能给所有客服看）：这些信就算在有人回过的邮件串里也不存。
-- googlemail.com 是一般人的 Gmail，不算
create function public.mail_is_system(a text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(a, '') ~* '@([a-z0-9-]+\.)*(google\.com|netlify\.com|github\.com)$'
$$;
-- 自动寄件人：不开工单。alert／notify／bounce 只有整个名字一样（或 + 后缀）才算，alert.sam@ 这种真人不挡
create function public.mail_is_auto(a text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(a, '') ~* '^(no-?reply|do-?not-?reply)([+._-][^@]*)?@'
      or coalesce(a, '') ~* '^(notifications?|notify|alerts?|mailer-daemon|postmaster|bounces?)(\+[^@]*)?@'
      or coalesce(a, '') ~* '[-.]no-?reply@'
      or public.mail_is_system(a)
$$;

create function public.mail_bridge_ok(p_key text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mail_bridge b
    where b.id = 1 and length(coalesce(p_key, '')) >= 32
      and b.key_hash = encode(extensions.digest(convert_to(p_key, 'UTF8'), 'sha256'), 'hex'))
$$;

-- 桥送新邮件进来（每次收信最后都会送一次，没新信就送空的：last_seen 只在这里更新，收信坏了页面才会变红）：p_threads = [{id, subject, messages: [{id, from, to, date, body}]}]，同一封信（gmail_id）只收一次
create function public.mail_bridge_push(p_key text, p_me text, p_threads jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  t jsonb; m jsonb; tid bigint; fresh boolean; d text; got int; n int := 0; v_me text := public.mail_addr(p_me); who text; at timestamptz; f text; nf int;
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  if v_me = '' or jsonb_typeof(p_threads) is distinct from 'array' or jsonb_array_length(p_threads) > 50 then
    raise exception 'bad payload' using errcode = '22023';
  end if;
  update public.mail_bridge set last_seen = now(), me = left(v_me, 200) where id = 1;
  for t in select value from jsonb_array_elements(p_threads) loop
    continue when coalesce(t ->> 'id', '') = '' or jsonb_typeof(t -> 'messages') is distinct from 'array';
    -- 新的邮件串里只有自动寄件人（或只有我们自己）寄来的信：不开工单，记下略过几封、最后是谁。已经有工单的（例如我们寄的提醒信）照常收
    if not exists (select 1 from public.mail_tickets x where x.thread_id = left(t ->> 'id', 100))
       and not exists (select 1 from jsonb_array_elements(t -> 'messages') x
                       where public.mail_addr(x ->> 'from') <> v_me and not public.mail_is_auto(public.mail_addr(x ->> 'from'))) then
      -- 只有我们自己寄的（通知服务中心、对方还没回）：等对方回信，不算略过
      continue when not exists (select 1 from jsonb_array_elements(t -> 'messages') x where public.mail_addr(x ->> 'from') <> v_me);
      update public.mail_bridge set skipped = skipped + 1,
          last_skipped_from = left((select public.mail_addr(x ->> 'from') from jsonb_array_elements(t -> 'messages') x
                                    where public.mail_addr(x ->> 'from') <> v_me limit 1), 200),
          last_skipped_at = now()
        where id = 1;
      continue;
    end if;
    -- 新工单先放最早的时间，下面用信的时间往上推（第一次同步旧信才不会都变成「刚刚」）
    insert into public.mail_tickets (thread_id, subject, last_at)
      values (left(t ->> 'id', 100), left(coalesce(t ->> 'subject', ''), 250), '-infinity')
      on conflict (thread_id) do update set thread_id = excluded.thread_id
      returning id, (xmax = 0) into tid, fresh;
    for m in select value from jsonb_array_elements(t -> 'messages') limit 50 loop
      continue when coalesce(m ->> 'id', '') = '';
      f := public.mail_addr(m ->> 'from');
      continue when f <> v_me and public.mail_is_system(f);   -- 混在真人邮件串里的系统信（验证码等）也不存
      d := case when f = v_me then 'out' else 'in' end;
      at := least(coalesce(nullif(m ->> 'date', '')::timestamptz, now()), now());
      nf := least(greatest(coalesce(case when m ->> 'files' ~ '^[0-9]{1,4}$' then (m ->> 'files')::int end, 0), 0), 20);
      insert into public.mail_messages (ticket_id, gmail_id, direction, from_addr, to_addr, body, sent_at, files)
        values (tid, left(m ->> 'id', 100), d, left(coalesce(m ->> 'from', ''), 300), left(coalesce(m ->> 'to', ''), 1000),
                left(coalesce(m ->> 'body', ''), 20000), at, nf)
        on conflict (gmail_id) do nothing;
      get diagnostics got = row_count;
      if got = 0 then   -- 收过的信：只补附件数（以前的版本没回报）
        update public.mail_messages set files = nf where gmail_id = left(m ->> 'id', 100) and files < nf and not files_closed;
        continue;
      end if;
      n := n + 1;
      who := case when d = 'in' then m ->> 'from' else m ->> 'to' end;
      update public.mail_tickets set
        last_at = greatest(last_at, at),
        counterpart = case when counterpart = '' then left(public.mail_addr(who), 200) else counterpart end,
        counterpart_name = case when counterpart = '' then public.mail_name(who) else counterpart_name end,
        unread = unread or d = 'in',
        snippet = case when at >= last_at then left(regexp_replace(coalesce(m ->> 'body', ''), '\s+', ' ', 'g'), 160) else snippet end,
        status = case when d = 'in' and status in ('doing', 'done', 'closed') then 'waiting' else status end   -- 学员又来信：等我们回（已解决、已关闭的也重新打开）
      where id = tid;
    end loop;
    update public.mail_tickets set last_at = now() where id = tid and last_at = '-infinity';
    if fresh then   -- 新工单：照主旨和信的开头猜服务类型、优先级（客服可以改）
      update public.mail_tickets x set category = public.mail_guess_category(x.subject || ' ' || x.snippet),
          priority = public.mail_guess_priority(x.subject || ' ' || x.snippet)
        where x.id = tid;
    end if;
  end loop;
  return n;
end $$;

-- 桥问：哪些信的附件还没传完，连同已经收到第几个（旧的先，一次最多 10 封）。顺便把 90 天前的附件内容清掉
create function public.mail_bridge_files_needed(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  update public.mail_files set data = null, note = '超过 90 天，内容已清掉，请到 Gmail 下载'
    where data is not null and created_at < now() - interval '90 days';
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.gmail_id,
      'have', coalesce((select jsonb_agg(f.idx order by f.idx) from public.mail_files f where f.message_id = x.id), '[]'::jsonb)) order by x.id)
    from (select m.id, m.gmail_id from public.mail_messages m
          where m.files > 0 and not m.files_closed
            and m.files > (select count(*) from public.mail_files f where f.message_id = m.id)
          order by m.id limit 10) x), '[]'::jsonb);
end $$;

-- 附件档名：控制字元、斜线、会把档名倒过来显示的方向字元都换成 _
create function public.mail_file_name(s text) returns text language sql immutable set search_path = '' as $$
  select left(nullif(trim(regexp_replace(coalesce(s, ''), '[[:cntrl:]/\\' || U&'\200E\200F\202A-\202E\2066-\2069' || ']', '_', 'g')), ''), 200)
$$;

-- 桥传一个附件（p_data 是 base64；太大或读不到就不带内容，只记档名和原因）。同一个附件只收一次。
-- 云端空间满了、同一个寄件人今天传太多，也只记档名
create function public.mail_bridge_attach(p_key text, p_gmail_id text, p_idx int, p_name text, p_mime text, p_size int, p_data text, p_note text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare mid bigint; nf int; who text; bin bytea; note text := left(p_note, 200);
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  select id, files, public.mail_addr(from_addr) into mid, nf, who from public.mail_messages where gmail_id = p_gmail_id;
  if mid is null or p_idx is null or p_idx < 0 or p_idx >= nf then raise exception 'bad attachment' using errcode = '22023'; end if;
  if p_data is not null then
    if length(p_data) > 7000000 then raise exception 'attachment too big' using errcode = '22023'; end if;
    if (select coalesce(sum(octet_length(data)), 0) from public.mail_files) + length(p_data) * 3 / 4 > 200 * 1048576 then
      note := '云端附件空间满了，请到 Gmail 下载';
    elsif (select coalesce(sum(octet_length(f.data)), 0) from public.mail_files f join public.mail_messages m on m.id = f.message_id
           where public.mail_addr(m.from_addr) = who and f.created_at > now() - interval '1 day') + length(p_data) * 3 / 4 > 50 * 1048576 then
      note := '这个寄件人今天的附件太多了，请到 Gmail 下载';
    else
      bin := decode(p_data, 'base64');
    end if;
  end if;
  insert into public.mail_files (message_id, idx, name, mime, size, data, note)
    values (mid, p_idx, coalesce(public.mail_file_name(p_name), '附件' || (p_idx + 1)),
            case when lower(coalesce(p_mime, '')) ~ '^[a-z0-9.+-]{1,40}/[a-z0-9.+-]{1,60}$' then lower(p_mime) else 'application/octet-stream' end,
            greatest(coalesce(p_size, octet_length(bin), 0), 0), bin, case when bin is null then coalesce(note, '没有内容，请到 Gmail 下载') end)
    on conflict (message_id, idx) do nothing;
  return found;
end $$;

-- 桥说这封信的附件处理完了（或一直处理不了、放弃了）：没收到的补一行「没传上来」，页面才知道要去 Gmail 看；关起来不再等
create function public.mail_bridge_files_done(p_key text, p_gmail_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  insert into public.mail_files (message_id, idx, name, size, note)
    select m.id, g, '附件' || (g + 1), 0, '没传上来，请到 Gmail 下载'
    from public.mail_messages m, generate_series(0, m.files - 1) g
    where m.gmail_id = p_gmail_id and not m.files_closed
    on conflict (message_id, idx) do nothing;
  update public.mail_messages set files_closed = true where gmail_id = p_gmail_id;
end $$;

-- 页面下载附件（老板、海外客服）：回传档名和 base64 内容
create function public.mail_file_get(p_id bigint) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.hq_role()) in ('boss', 'os') then
    (select jsonb_build_object('name', f.name, 'data', translate(encode(f.data, 'base64'), E'\n', '')) from public.mail_files f where f.id = p_id and f.data is not null)
  end
$$;

-- 桥拿要寄的信（一次最多 20 封）。寄到一半中断（30 分钟还在 sending）的标成失败、请人去 Gmail 确认，不会再寄第二次
-- p_notices：新版的桥才拿带附件的信（通知、附了档的回信）；旧版桥照旧呼叫两个参数的版本，拿不到这些，不会寄出没附件的信
create function public.mail_bridge_pull(p_key text, p_limit int, p_notices boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_out jsonb;
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  update public.mail_outbox set status = 'failed', error = '寄出时中断：请到 Gmail「已寄出」确认有没有寄到，没有再重新寄'
    where status = 'sending' and picked_at < now() - interval '30 minutes';
  if p_notices then update public.mail_bridge set notice_pull_at = now() where id = 1; end if;
  -- 通知全部寄完（没有排队、寄出中的）：附件内容清掉，只留档名
  update public.mail_notice_files f set data = null
    where f.data is not null and not exists (select 1 from public.mail_outbox o where o.notice_id = f.notice_id and o.status in ('queued', 'sending'));
  with pick as (
    -- 回信先寄：免费 Gmail 一天只能寄 100 位，通知不能把当天回信的额度吃光
    select o.id from public.mail_outbox o where o.status = 'queued' and (p_notices or (o.kind <> 'notice' and o.notice_id is null)) order by (o.kind = 'notice'), o.id
    limit least(greatest(coalesce(p_limit, 0), 0), 20) for update skip locked
  ), upd as (
    update public.mail_outbox o set status = 'sending', picked_at = now() from pick where o.id = pick.id
    returning o.id, o.kind, o.ticket_id, o.center_id, o.notice_id, o.subject, o.body
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'subject', u.subject, 'body', u.body,
           'thread_id', t.thread_id, 'to', c.email, 'notice_id', u.notice_id) order by u.id), '[]'::jsonb)
    into v_out
    from upd u left join public.mail_tickets t on u.kind = 'reply' and t.id = u.ticket_id
              left join public.mail_centers c on u.kind in ('new', 'notice') and c.id = u.center_id and c.active;
  return v_out;
end $$;

create function public.mail_bridge_pull(p_key text, p_limit int) returns jsonb language sql security definer set search_path = '' as $$
  select public.mail_bridge_pull(p_key, p_limit, false)
$$;

-- 桥回报寄出结果。新信寄成功：开一张工单（已解决；对方回信就会重新打开）
create function public.mail_bridge_done(p_key text, p_id bigint, p_ok boolean, p_error text, p_thread text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.mail_outbox; c public.mail_centers; tid bigint; late boolean;
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  update public.mail_outbox set status = case when p_ok then 'sent' else 'failed' end,
      error = case when p_ok then null else left(coalesce(p_error, '寄不出去'), 500) end,
      sent_at = case when p_ok then now() end
    where id = p_id and status = 'sending'
    returning * into o;
  if not found or not p_ok then return; end if;
  if o.kind = 'new' and coalesce(p_thread, '') <> '' then
    select * into c from public.mail_centers where id = o.center_id;
    insert into public.mail_tickets (thread_id, subject, counterpart, counterpart_name, status, unread)
      values (left(p_thread, 100), o.subject, coalesce(lower(c.email), ''), coalesce(c.name, ''), 'done', false)
      on conflict (thread_id) do update set last_at = now()
      returning id into tid;
    update public.mail_outbox set ticket_id = tid where id = o.id;
  elsif o.kind = 'compose' then
    -- 寄出了：补上邮件串编号，学员回信就会进同一张工单
    update public.mail_tickets set thread_id = case when coalesce(p_thread, '') <> '' and not exists (select 1 from public.mail_tickets x where x.thread_id = left(p_thread, 100))
          then left(p_thread, 100) else thread_id end,
        last_at = now(), first_reply_at = coalesce(first_reply_at, now())
      where id = o.ticket_id;
  elsif o.kind = 'reply' then
    -- 寄的时候对方刚好又来信（收信、寄信可以同时跑）：还没人看过，不能当成处理中、已读
    late := exists (select 1 from public.mail_tickets t where t.id = o.ticket_id and t.unread)
      or exists (select 1 from public.mail_messages m where m.ticket_id = o.ticket_id and m.direction = 'in' and m.sent_at > o.created_at);
    update public.mail_tickets set status = case when status in ('new', 'waiting') and not late then 'doing' else status end, unread = late and unread, last_at = now(),
        first_reply_at = coalesce(first_reply_at, now())
      where id = o.ticket_id;
  end if;
end $$;

-- 页面看桥有没有在跑（最后联络时间、用哪个邮箱、略过几封系统信）
create function public.mail_bridge_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.hq_role()) in ('boss', 'os')
    then coalesce((select jsonb_build_object('me', b.me, 'last_seen', b.last_seen, 'skipped', b.skipped,
                    'last_skipped_from', b.last_skipped_from, 'last_skipped_at', b.last_skipped_at, 'web_url', b.web_url, 'notice_pull_at', b.notice_pull_at, 'quick', b.quick)
                   from public.mail_bridge b where b.id = 1), '{}'::jsonb) end
$$;

-- 桥把自己的网页应用程式网址交上来（页面「立即同步」用；只有 Google Apps Script 的正式网址收）
create function public.mail_bridge_hello(p_key text, p_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  if p_url is not null and p_url !~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]{20,200}/exec$' then
    raise exception 'bad url' using errcode = '22023';
  end if;
  update public.mail_bridge set web_url = p_url, quick = false where id = 1;   -- 旧版桥只会叫这个：退回旧版时就不再叫它快看
end $$;

revoke execute on function public.mail_addr(text), public.mail_name(text), public.mail_file_name(text), public.mail_is_auto(text), public.mail_is_system(text), public.mail_bridge_ok(text),
  public.mail_bridge_push(text, text, jsonb), public.mail_bridge_pull(text, int), public.mail_bridge_pull(text, int, boolean), public.mail_bridge_done(text, bigint, boolean, text, text),
  public.mail_bridge_status(), public.mail_bridge_files_needed(text), public.mail_bridge_attach(text, text, int, text, text, int, text, text),
  public.mail_bridge_files_done(text, text), public.mail_file_get(bigint), public.mail_bridge_hello(text, text) from public, anon, authenticated;
grant execute on function public.mail_bridge_push(text, text, jsonb), public.mail_bridge_pull(text, int), public.mail_bridge_pull(text, int, boolean),
  public.mail_bridge_done(text, bigint, boolean, text, text), public.mail_bridge_files_needed(text),
  public.mail_bridge_attach(text, text, int, text, text, int, text, text), public.mail_bridge_files_done(text, text), public.mail_bridge_hello(text, text) to anon;
grant execute on function public.mail_bridge_status(), public.mail_file_get(bigint) to authenticated;

-- 一包要寄出去的附件（通知、附了档的回信共用）：检查附件、存起来，回传编号。只给下面的函数用
create function public.mail_bundle_add(p_title text, p_count int, p_files jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare nid bigint; f jsonb; i int := 0; total bigint := 0; b bytea; nm text;
begin
  p_files := coalesce(p_files, '[]'::jsonb);
  if jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) > 5 then raise exception '附件最多 5 个' using errcode = '22023'; end if;
  insert into public.mail_notices (subject, centers) values (left(p_title, 250), p_count) returning id into nid;
  for f in select value from jsonb_array_elements(p_files) loop
    nm := f ->> 'name';
    -- 会执行程序的档案不能从公司 Gmail 寄出去（跟页面 mail.js 的 RISKY 同一份清单；结尾的点和空白先去掉）
    if rtrim(coalesce(nm, ''), '. ') ~* '\.(exe|msi|bat|cmd|com|scr|pif|cpl|js|jse|vbs|vbe|wsf|wsh|hta|ps1|lnk|jar|apk|dll|reg|iso|img|vhdx?|html?|svg|chm|msc|url|iqy|one|xll|xlam|ppam|docm|xlsm|pptm|dotm|xltm)$' then
      raise exception '这种档案不能寄：%', nm using errcode = '22023';
    end if;
    b := decode(coalesce(f ->> 'data', ''), 'base64');
    total := total + octet_length(b);
    if octet_length(b) = 0 or total > 10485760 then raise exception '附件合计最多 10 MB，也不能是空档' using errcode = '22023'; end if;
    insert into public.mail_notice_files (notice_id, idx, name, mime, size, data)
      values (nid, i, nm, case when f ->> 'mime' ~ '^[a-z0-9.+-]{1,40}/[a-z0-9.+-]{1,60}$' then f ->> 'mime' else 'application/octet-stream' end,
              octet_length(b), b);
    i := i + 1;
  end loop;
  if (select coalesce(sum(octet_length(x.data)), 0) from public.mail_notice_files x) > 100 * 1048576 then
    raise exception '等着寄的附件太多（超过 100 MB），请等前面的通知寄完再寄' using errcode = '54000';
  end if;
  return nid;
end $$;

-- 页面寄通知（老板、海外客服）：p_title = 纪录上的标题（没填称呼的主旨），p_items = [{center_id, subject, body}]（称呼页面已填好），
-- p_files = [{name, mime, data(base64)}]。全部成功才算：有一个中心不在名单上、附件不对、排太多，整份都不寄
create function public.mail_notice_queue(p_title text, p_items jsonb, p_files jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare nid bigint; it jsonb;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限寄通知' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception '一次寄 1 到 30 个服务中心' using errcode = '22023';
  end if;
  if (select count(distinct (x ->> 'center_id')::bigint) from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items) then
    raise exception '同一个服务中心选了两次' using errcode = '22023';
  end if;
  -- 通知自己算：每人一小时最多 60 封（免费 Gmail 一天也只能寄 100 位，回信优先）
  if (select count(*) from public.mail_outbox o where o.kind = 'notice' and o.created_by = split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1)
        and o.created_at > now() - interval '1 hour') + jsonb_array_length(p_items) > 60 then
    raise exception '一小时内最多寄 60 封通知，请稍后再寄或少勾几个中心' using errcode = '54000';
  end if;
  nid := public.mail_bundle_add(coalesce(nullif(trim(p_title), ''), p_items -> 0 ->> 'subject', ''), jsonb_array_length(p_items), p_files);
  for it in select value from jsonb_array_elements(p_items) loop
    if not exists (select 1 from public.mail_centers c where c.id = (it ->> 'center_id')::bigint and c.active) then
      raise exception '有服务中心不在名单上或已停用，请重新整理页面' using errcode = '22023';
    end if;
    if trim(coalesce(it ->> 'subject', '')) = '' or trim(coalesce(it ->> 'body', '')) = '' then
      raise exception '每封都要有主旨和内容' using errcode = '22023';
    end if;
    insert into public.mail_outbox (kind, center_id, notice_id, subject, body)
      values ('notice', (it ->> 'center_id')::bigint, nid, it ->> 'subject', it ->> 'body');
  end loop;
  return nid;
end $$;

-- 桥拿附件时云端暂时不行：把这封放回排队，下次再寄（不算寄不出去）
create function public.mail_bridge_requeue(p_key text, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  update public.mail_outbox set status = 'queued', picked_at = null where id = p_id and status = 'sending';
end $$;

-- 桥拿通知的附件（base64）。内容已经清掉的 data 是 null，桥就不寄
create function public.mail_bridge_notice_files(p_key text, p_notice bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', f.name, 'mime', f.mime, 'data', translate(encode(f.data, 'base64'), E'\n', '')) order by f.idx)
    from public.mail_notice_files f where f.notice_id = p_notice), '[]'::jsonb);
end $$;
revoke execute on function public.mail_notice_queue(text, jsonb, jsonb), public.mail_bridge_notice_files(text, bigint), public.mail_bridge_requeue(text, bigint) from public, anon, authenticated;
grant execute on function public.mail_notice_queue(text, jsonb, jsonb) to authenticated;
grant execute on function public.mail_bridge_notice_files(text, bigint), public.mail_bridge_requeue(text, bigint) to anon;

-- 工单回信（可以附档）：附档的回信只有新版桥会寄。手动建的工单没有邮件串，不能回信
create function public.mail_reply_queue(p_ticket bigint, p_body text, p_files jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare nid bigint; oid bigint; t public.mail_tickets;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限回信' using errcode = '42501'; end if;
  select * into t from public.mail_tickets where id = p_ticket;
  if not found or t.source <> 'email' then raise exception '这张工单没有邮件串，不能回信，请写内部备注' using errcode = '22023'; end if;
  if trim(coalesce(p_body, '')) = '' then raise exception '请写回信内容' using errcode = '22023'; end if;
  if jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 0 then
    -- 防止一直排附档回信塞满附件空间：每人一小时最多 30 封附档回信
    if (select count(*) from public.mail_outbox o where o.kind = 'reply' and o.notice_id is not null and o.created_at > now() - interval '1 hour'
        and o.created_by = split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1)) >= 30 then
      raise exception '一小时内附档回信太多（每人最多 30 封），请稍后再寄' using errcode = '54000';
    end if;
    nid := public.mail_bundle_add(left('回信：' || coalesce(nullif(t.subject, ''), '工单 ' || t.id), 250), 1, p_files);
  end if;
  insert into public.mail_outbox (kind, ticket_id, notice_id, body) values ('reply', p_ticket, nid, p_body) returning id into oid;
  return oid;
end $$;

-- 手动建工单（电话、WhatsApp 来的问题）：不寄信；账号是共用的，由网页右上角选的客服（p_agent，要是名单上使用中的人）负责，
-- 没选就先不指派；说明放进内部备注，也记这位客服
create function public.mail_ticket_create(p_subject text, p_name text, p_email text, p_category text, p_priority text, p_note text, p_agent text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare tid bigint; v_email text := lower(trim(coalesce(p_email, '')));
  v_agent text := (select a.name from public.mail_agents a where a.name = p_agent and a.active);
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限建工单' using errcode = '42501'; end if;
  if trim(coalesce(p_subject, '')) = '' then raise exception '请写主旨' using errcode = '22023'; end if;
  if v_email <> '' and v_email !~ '^[^@[:space:]<>,;"]+@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$' then
    raise exception '邮箱格式不对' using errcode = '22023';
  end if;
  insert into public.mail_tickets (thread_id, subject, counterpart, counterpart_name, source, status, unread, priority, category, snippet, assignee)
    values ('manual-' || gen_random_uuid(), left(trim(p_subject), 250), left(v_email, 200), left(trim(coalesce(p_name, '')), 120), 'manual', 'new', false,
      case when p_priority in ('high', 'medium', 'low') then p_priority else 'medium' end,
      coalesce((select c.name from public.mail_categories c where c.name = p_category and c.active), ''),
      left(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g'), 160),
      v_agent)
    returning id into tid;
  if trim(coalesce(p_note, '')) <> '' then insert into public.mail_notes (ticket_id, body, agent) values (tid, left(p_note, 5000), v_agent); end if;
  return tid;
end $$;

-- 猜服务类型：主旨或信的开头有某一类的关键字（照排序，先中先算）；猜不到就空白（未分类）
-- shortcut: 用「包含这个字」比对，英文短字可能误中（form → information）；客服可以改，误中多了再改成整个字比对
create function public.mail_guess_category(t text) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select c.name from public.mail_categories c, unnest(string_to_array(c.keywords, ',')) k
    where c.active and length(trim(k)) > 0 and position(lower(trim(k)) in lower(coalesce(t, ''))) > 0
    order by c.sort, c.id limit 1), '')
$$;
create function public.mail_guess_priority(t text) returns text language sql immutable set search_path = '' as $$
  select case when coalesce(t, '') ~* '(紧急|急件|投诉|退款|urgent|asap|complaint|refund)' then 'high' else 'medium' end
$$;
revoke execute on function public.mail_bundle_add(text, int, jsonb), public.mail_reply_queue(bigint, text, jsonb), public.mail_ticket_create(text, text, text, text, text, text, text),
  public.mail_guess_category(text), public.mail_guess_priority(text) from public, anon, authenticated;
grant execute on function public.mail_reply_queue(bigint, text, jsonb), public.mail_ticket_create(text, text, text, text, text, text, text) to authenticated;

-- ═══ 2026-12：写新邮件、封锁寄件人、客服自己管服务类型和客服名单 ═══
-- ① 写新邮件（kind = 'compose'）：mail_compose_queue 先建工单（thread_id 先放 'pending-…'、状态处理中），再排一封信；
--    桥接寄出后 mail_bridge_done 补上 Gmail 邮件串编号，学员回信就进同一张工单。桥接（bridge.gs）不用改：寄新信那段本来就用 job.to
alter table public.mail_outbox add column to_addr text check (to_addr is null or (length(to_addr) <= 200 and to_addr ~ '^[^@[:space:]<>,;"]+@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$'));
alter table public.mail_outbox drop constraint mail_outbox_kind_check;
alter table public.mail_outbox add constraint mail_outbox_kind_check check (kind in ('reply', 'new', 'notice', 'compose'));
alter table public.mail_outbox drop constraint mail_outbox_check;
alter table public.mail_outbox add constraint mail_outbox_check check ((kind = 'reply' and center_id is null and to_addr is null) or (kind = 'new' and center_id is not null and to_addr is null)
  or (kind = 'notice' and center_id is not null and notice_id is not null and to_addr is null)
  or (kind = 'compose' and center_id is null and ticket_id is not null and to_addr is not null));

create function public.mail_compose_queue(p_to text, p_name text, p_subject text, p_body text, p_category text, p_priority text, p_agent text, p_files jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare tid bigint; nid bigint; v_to text := lower(trim(coalesce(p_to, '')));
  v_agent text := (select a.name from public.mail_agents a where a.name = p_agent and a.active);
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限寄信' using errcode = '42501'; end if;
  if v_to !~ '^[^@[:space:]<>,;"]+@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$' or length(v_to) > 200 then raise exception '收件人邮箱格式不对' using errcode = '22023'; end if;
  if trim(coalesce(p_subject, '')) = '' then raise exception '请写主旨' using errcode = '22023'; end if;
  if p_subject ~ '[\r\n]' then raise exception '主旨不能换行' using errcode = '22023'; end if;
  if trim(coalesce(p_body, '')) = '' then raise exception '请写内容' using errcode = '22023'; end if;
  insert into public.mail_tickets (thread_id, subject, counterpart, counterpart_name, source, status, unread, priority, category, snippet, assignee)
    values ('pending-' || gen_random_uuid(), left(trim(p_subject), 250), v_to, left(trim(coalesce(p_name, '')), 120), 'email', 'doing', false,
      case when p_priority in ('high', 'medium', 'low') then p_priority else 'medium' end,
      coalesce((select c.name from public.mail_categories c where c.name = p_category and c.active), ''),
      left(regexp_replace(p_body, '\s+', ' ', 'g'), 160), v_agent)
    returning id into tid;
  if jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 0 then
    nid := public.mail_bundle_add(left('新邮件：' || trim(p_subject), 250), 1, p_files);
  end if;
  insert into public.mail_outbox (kind, ticket_id, to_addr, notice_id, subject, body) values ('compose', tid, v_to, nid, left(trim(p_subject), 250), p_body);
  return tid;
end $$;
revoke execute on function public.mail_compose_queue(text, text, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.mail_compose_queue(text, text, text, text, text, text, text, jsonb) to authenticated;
-- 同一次也改了（完整内容看云端）：
--   mail_reply_queue：thread_id like 'pending-%'（新邮件还没寄出）就不让回
--   mail_bridge_pull：returning 多带 to_addr，'to' = coalesce(服务中心邮箱, to_addr)
--   mail_bridge_done：kind = 'compose' 寄出后 update mail_tickets set thread_id = p_thread（没被别的工单用掉才换）, last_at, first_reply_at
--   mail_bridge_push：「新邮件串要不要开工单」那段，寄件人也要 not public.mail_is_blocked(...)

-- ② 封锁寄件人：整个邮箱（a@b.com）或整个网域（@b.com）。只挡新的邮件串变工单，已经有的工单照常收
create table public.mail_blocked (
  id bigint generated always as identity primary key,
  pattern text not null unique check (pattern = lower(pattern) and length(pattern) <= 200
    and pattern ~ '^([^@[:space:]<>,;"]+)?@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$'),
  note text not null default '' check (length(note) <= 100),
  agent text check (agent is null or length(agent) <= 60),
  created_at timestamptz not null default now()
);
alter table public.mail_blocked enable row level security;
revoke all on public.mail_blocked from anon, authenticated;
grant select, delete on public.mail_blocked to authenticated;
create policy mail_blocked_read on public.mail_blocked for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create policy mail_blocked_del on public.mail_blocked for delete to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create function public.mail_is_blocked(a text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mail_blocked b where b.pattern = lower(coalesce(a, ''))
    or (left(b.pattern, 1) = '@' and right(lower(coalesce(a, '')), length(b.pattern)) = b.pattern))
$$;
revoke execute on function public.mail_is_blocked(text) from public, anon, authenticated;
-- mail_block_add(p_pattern, p_note, p_agent, p_close)：新增封锁（不能封整个 gmail / outlook / qq… 网域），p_close 时把这个寄件人未结的工单关掉，回传关了几张

-- ③ 服务类型：海外客服也能新增、改关键字、停用；名称后来也可以改了（见最后 mail_settings_edit）
create policy mail_categories_os_add on public.mail_categories for insert to authenticated with check ((select public.hq_role()) = 'os');
create policy mail_categories_os_edit on public.mail_categories for update to authenticated using ((select public.hq_role()) = 'os') with check ((select public.hq_role()) = 'os');
-- mail_reclassify()：未分类、还没结的工单照现在的关键字再猜一次，回传分了几张

-- ④ 客服名单：海外客服也能管，但只能透过函数（不能删、不能改名，纪录要留着）
--   mail_agent_add(p_name)：新增；以前有过的就恢复使用中
--   mail_agent_leave(p_name)：停用；手上未结的工单一张一张分给当下未结最少的使用中同事，回传 {moved, to: {名字: 张数}}
--   （没有其他使用中的同事就变未指派）

-- ⑤ 审核部意见（同月）：
--   mail_tickets_touch：current_setting('mail.keep_updated') = '1' 时不刷新 updated_at。mail_reclassify、mail_agent_leave 会设这个，
--     系统自动改的不算「有跟进」，逾期提醒才不会被藏起来
--   mail_compose_retry(p_outbox)：新邮件没寄出（failed／cancelled、工单还是 pending-）就在同一张工单重排一封；附件已经清掉就不带，
--     回传 {with_files, had_files}；同一张工单已有一封在排队就不让
--   下面两个函数的完整定义取代上面同名的（主旨挡所有控制字元；登记的服务中心不能封锁）
-- 主旨挡所有控制字元；登记的服务中心不能封锁
create or replace function public.mail_compose_queue(p_to text, p_name text, p_subject text, p_body text, p_category text, p_priority text, p_agent text, p_files jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare tid bigint; nid bigint; v_to text := lower(trim(coalesce(p_to, '')));
  v_agent text := (select a.name from public.mail_agents a where a.name = p_agent and a.active);
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限寄信' using errcode = '42501'; end if;
  if v_to !~ '^[^@[:space:]<>,;"]+@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$' or length(v_to) > 200 then raise exception '收件人邮箱格式不对' using errcode = '22023'; end if;
  if trim(coalesce(p_subject, '')) = '' then raise exception '请写主旨' using errcode = '22023'; end if;
  if p_subject ~ '[[:cntrl:]\u0085\u2028\u2029]' then raise exception '主旨不能换行' using errcode = '22023'; end if;
  if trim(coalesce(p_body, '')) = '' then raise exception '请写内容' using errcode = '22023'; end if;
  insert into public.mail_tickets (thread_id, subject, counterpart, counterpart_name, source, status, unread, priority, category, snippet, assignee)
    values ('pending-' || gen_random_uuid(), left(trim(p_subject), 250), v_to, left(trim(coalesce(p_name, '')), 120), 'email', 'doing', false,
      case when p_priority in ('high', 'medium', 'low') then p_priority else 'medium' end,
      coalesce((select c.name from public.mail_categories c where c.name = p_category and c.active), ''),
      left(regexp_replace(p_body, '\s+', ' ', 'g'), 160), v_agent)
    returning id into tid;
  if jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 0 then
    nid := public.mail_bundle_add(left('新邮件：' || trim(p_subject), 250), 1, p_files);
  end if;
  insert into public.mail_outbox (kind, ticket_id, to_addr, notice_id, subject, body) values ('compose', tid, v_to, nid, left(trim(p_subject), 250), p_body);
  return tid;
end $$;

create or replace function public.mail_block_add(p_pattern text, p_note text, p_agent text, p_close boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare v text := lower(trim(coalesce(p_pattern, ''))); n int := 0;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限' using errcode = '42501'; end if;
  if v !~ '^([^@[:space:]<>,;"]+)?@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$' or length(v) > 200 then
    raise exception '请输入邮箱（a@b.com）或网域（@b.com）' using errcode = '22023'; end if;
  if v ~* '@(gmail|googlemail|outlook|hotmail|yahoo|icloud|qq|163|126)\.com$' and left(v, 1) = '@' then
    raise exception '不能封锁整个 % （学员也用），请输入完整邮箱', v using errcode = '22023'; end if;
  if exists (select 1 from public.mail_centers c where c.active and (lower(c.email) = v or (left(v, 1) = '@' and right(lower(c.email), length(v)) = v))) then
    raise exception '这是登记的服务中心邮箱（或网域），不能封锁' using errcode = '22023'; end if;
  insert into public.mail_blocked (pattern, note, agent) values (v, left(trim(coalesce(p_note, '')), 100),
    (select a.name from public.mail_agents a where a.name = p_agent)) on conflict (pattern) do nothing;
  -- 封锁就一定关闭（p_close 只是留给旧网页，不再看）
  update public.mail_tickets t set status = 'closed' where t.status <> 'closed' and t.source = 'email'
    and (t.counterpart = v or (left(v, 1) = '@' and right(t.counterpart, length(v)) = v));
  get diagnostics n = row_count;
  -- 封锁前排好、还没交给 Gmail 的信也不寄了
  update public.mail_outbox o set status = 'cancelled' from public.mail_tickets t where o.ticket_id = t.id and o.kind in ('reply', 'compose') and o.status = 'queued'
    and (t.counterpart = v or (left(v, 1) = '@' and right(t.counterpart, length(v)) = v));
  return n;
end $$;

-- 封锁中的寄件人：工单一直是「已关闭」，解封以前谁都不能改状态、也不能回信（migration mail_blocked_lock）
-- 触发器照名字先后跑：mail_tickets_a_… 要在 mail_tickets_touch 前面，解决时间才算得对
create function public.mail_tickets_blocked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.source = 'email' and new.status <> 'closed' and public.mail_is_blocked(new.counterpart) then
    if old.status = 'closed' and coalesce((select public.hq_role()), '') in ('boss', 'os') then
      raise exception '这个寄件人已封锁，工单只能是已关闭。要改状态请先解封' using errcode = '42501'; end if;
    new.status := 'closed'; new.unread := old.unread;   -- 旧邮件串又来信：信照收，但不重新打开、不提示有新信
  end if;
  return new;
end $$;
revoke execute on function public.mail_tickets_blocked() from public, anon, authenticated;
create trigger mail_tickets_a_blocked before update on public.mail_tickets for each row execute function public.mail_tickets_blocked();
create function public.mail_outbox_blocked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- 先看身份：别的账号本来就不能写，不要让他从不同的错误讯息试出哪张工单被封锁
  if new.kind in ('reply', 'compose') and coalesce((select public.hq_role()), '') in ('boss', 'os')
     and exists (select 1 from public.mail_tickets t where t.id = new.ticket_id and public.mail_is_blocked(t.counterpart)) then
    raise exception '这个邮箱已封锁，不能寄信给他。要寄请先解封' using errcode = '42501'; end if;
  return new;
end $$;
revoke execute on function public.mail_outbox_blocked() from public, anon, authenticated;
create trigger mail_outbox_blocked before insert on public.mail_outbox for each row execute function public.mail_outbox_blocked();
-- 以前封锁时留下没关的，补关
update public.mail_tickets t set status = 'closed' where t.status <> 'closed' and t.source = 'email' and public.mail_is_blocked(t.counterpart);

-- 提醒服务中心：信息模版中英文各一份，海外客服自己改（migration mail_templates_bilingual）
-- overdue_mail、overdue_wa：未提交订单提醒的邮件、WhatsApp，各只有一份；notice：平常的格式。中文版可以空着，页面就用英文
alter table public.mail_templates add column subject_zh text not null default '' check (length(subject_zh) <= 250),
  add column body_zh text not null default '' check (length(body_zh) <= 20000);
alter table public.mail_templates drop constraint mail_templates_kind_check;
alter table public.mail_templates add constraint mail_templates_kind_check check (kind in ('notice', 'reply', 'overdue_mail', 'overdue_wa'));
create unique index mail_templates_overdue_one on public.mail_templates (kind) where kind in ('overdue_mail', 'overdue_wa');
-- 只能改内容：种类、名称、停用照旧要老板（policy 管不到栏位，用触发器挡）
drop policy mail_templates_os_edit on public.mail_templates;
create policy mail_templates_os_edit on public.mail_templates for update to authenticated using ((select public.hq_role()) = 'os') with check ((select public.hq_role()) = 'os');
create function public.mail_templates_os_only_text() returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce((select public.hq_role()), '') = 'os' and (new.kind <> old.kind or (old.kind <> 'reply' and row(new.title, new.active, new.sort) is distinct from row(old.title, old.active, old.sort))) then
    raise exception '这里只能改主旨和内容' using errcode = '42501'; end if;
  return new;
end $$;
revoke execute on function public.mail_templates_os_only_text() from public, anon, authenticated;
create trigger mail_templates_os_only_text before update on public.mail_templates for each row execute function public.mail_templates_os_only_text();
insert into public.mail_templates (kind, title, sort, subject, body, subject_zh, body_zh) values
('overdue_mail', '未提交订单提醒 · 邮件', 1, 'Reminder: [Order Count] Overdue Order(s) Not Yet Submitted', 'Dear [Service Center Name],

This is HQ Customer Service. Our records show that the following [Order Count] order(s) have been approved by Finance but have not yet been submitted in the system:

[Order List]

Please verify the order details with the student, then click "Submit Order" under "Order Records" in the system as soon as possible. Orders that have not been submitted cannot be reviewed.

If you have already submitted these orders, please disregard this email. Should you have any questions, feel free to contact us.

Thank you.

Best regards,
HQ Customer Service', '提醒：有 [Order Count] 张订单还没提交', '[Service Center Name] 您好：

这里是总部客服部。以下 [Order Count] 张订单财务已经审核通过，但还没有在系统里提交：

[Order List]

请跟学员核对订单内容，确认无误后，尽快到后台「订单记录」点「提交订单」。没有提交的订单，总部没办法审核。

如果您已经提交，请不用理会这封邮件。有任何问题，欢迎跟我们联系。

谢谢！

总部客服部'),
('overdue_wa', '未提交订单提醒 · WhatsApp', 2, '', '*Reminder: Overdue Orders Not Yet Submitted*

Dear [Service Center Name],

The following [Order Count] order(s) have been approved by Finance but have not yet been submitted in the system:

[Order List]

Please check the details with the student, then click "Submit Order" under "Order Records" as soon as possible.

If you have already submitted, please ignore this message. Thank you!

HQ Customer Service', '', '*提醒：有订单还没提交*

[Service Center Name] 您好：

以下 [Order Count] 张订单财务已经审核通过，但还没有在系统里提交：

[Order List]

请跟学员核对内容，确认无误后，尽快到后台「订单记录」点「提交订单」。

如果已经提交，请不用理会这条信息。谢谢！

总部客服部');
update public.mail_templates set subject_zh = '请处理：订单被退回，需要更正 – [Student Name]（[Order No.]）', body_zh = '[Service Center Name] 您好：

以下订单被退回，需要更正后重新提交：

- 学员：[Student Name]
- AD 编号：[AD No.]
- 订单编号：[Order No.]
- 退回原因：[Reason]

常见的退回原因：没有附图片；图片上没有圈出工具；一张图片圈了几个工具，但没有写数量。
工作日 11:30 以前审核通过的订单，当天 12:00 结算。

谢谢！

总部客服部' where kind = 'notice' and title = '订单被退回';
update public.mail_templates set subject_zh = '关于您的改单申请 – [Order No.]', body_zh = '[Service Center Name] 您好：

我们收到您要更改订单 [Order No.] 的申请。

订单审核后会锁定，所以由总部客服在 12:00 结算以前帮您更改，不收费用。

谢谢！

总部客服部' where kind = 'notice' and title = '改单申请（结算前）';
update public.mail_templates set subject_zh = '关于您的改单申请 – [Order No.]', body_zh = '[Service Center Name] 您好：

我们收到您要更改订单 [Order No.] 的申请。

这张订单已经在 12:00 结算，所以改单申请要逐级提交、逐级审批，并按规定收取改单费用。

谢谢！

总部客服部' where kind = 'notice' and title = '改单申请（结算后）';
update public.mail_templates set subject_zh = '寄件提醒 – 寄回马来西亚总部（[Order No.]）', body_zh = '[Service Center Name] 您好：

请把订单 [Order No.] 的物品寄到马来西亚总部。寄件时请注意：

- 包裹请申报低价值，低于 RM200。
- 牌匾的玻璃和螺丝不用寄回。

谢谢！

总部客服部' where kind = 'notice' and title = '寄件提醒（寄回马来西亚总部）';
update public.mail_templates set subject_zh = '提醒：请只转账到总部官方账号', body_zh = '[Service Center Name] 您好：

温馨提醒：您和学员付款时，请只转账到总部官方账号：

[Account details]

谢谢！

总部客服部' where kind = 'notice' and title = '只转账到总部官方账号';
update public.mail_templates set subject_zh = '提醒：请按正常流程发货', body_zh = '[Service Center Name] 您好：

我们发现 [Student Name] 的物品在还没有订单编号时就寄出了。下次请等订单编号出来以后，再按正常流程发货。

谢谢！

总部客服部' where kind = 'notice' and title = '按正常发货流程';
-- 签名里的邮箱不用写，对方看得到寄件人
update public.mail_templates set body = regexp_replace(body, '\s*csshuyi5796@gmail\.com\s*$', '') where kind in ('notice', 'reply');
-- 手动填格子的「提醒提交订单」不用了：放订单列表就会自动写。只停用，不删
update public.mail_templates set active = false where kind = 'notice' and title = '提醒提交订单';

-- 回信、新邮件可以有格式：粗体、字体、大小、颜色、列表、链接（migration mail_rich_body），也记是哪位客服写的（agent，只有内部看得到）
-- body 照旧存纯文字；html 只能有名单里的标签（跟 handbook/mail/rich.js 的 OK 同一条），旧版 bridge.gs 不认得 html，会寄纯文字
create function public.mail_html_ok(p text) returns boolean language sql immutable set search_path = '' as $$
  select length(p) between 1 and 100000 and regexp_replace(p,
    '</?(b|i|u|s|ul|ol|li|div|span|a)>|<br>|<span style="((font-family:[-a-zA-Z ,]+|font-size:(12|14|18|24)px|color:#[0-9a-f]{6});?)+">|<a href="(https?://|mailto:)[^"<>[:space:]]*">', '', 'g') !~ '[<>]'
$$;
alter table public.mail_outbox add column html text check (html is null or (kind in ('reply', 'compose') and public.mail_html_ok(html))),
  add column agent text check (length(agent) <= 60);   -- 网页右上角选的；账号共用，只能当参考
create function public.mail_reply_send(p_ticket bigint, p_body text, p_files jsonb, p_html text, p_agent text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v bigint := public.mail_reply_queue(p_ticket, p_body, p_files);   -- 权限、封锁、附件都由原本的函数查
begin
  update public.mail_outbox set html = p_html, agent = (select a.name from public.mail_agents a where a.name = p_agent and a.active) where id = v;
  return v;
end $$;
create function public.mail_compose_send(p_to text, p_name text, p_subject text, p_body text, p_category text, p_priority text, p_agent text, p_files jsonb, p_html text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v bigint := public.mail_compose_queue(p_to, p_name, p_subject, p_body, p_category, p_priority, p_agent, p_files);
begin
  update public.mail_outbox set html = p_html, agent = (select a.name from public.mail_agents a where a.name = p_agent and a.active) where ticket_id = v and kind = 'compose';
  return v;
end $$;
revoke execute on function public.mail_html_ok(text), public.mail_reply_send(bigint, text, jsonb, text, text), public.mail_compose_send(text, text, text, text, text, text, text, jsonb, text) from public, anon, authenticated;
-- 客服取消、「知道了」是直接改 mail_outbox，会跑到上面那条检查，所以要给执行权（只是比对文字，不读资料）
grant execute on function public.mail_html_ok(text) to authenticated;
grant execute on function public.mail_reply_send(bigint, text, jsonb, text, text), public.mail_compose_send(text, text, text, text, text, text, text, jsonb, text) to authenticated;
-- 桥拿信：多给 html；重寄：格式一起带过去（其他照旧，完整定义取代上面同名的）
create or replace function public.mail_bridge_pull(p_key text, p_limit integer, p_notices boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_out jsonb;
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  update public.mail_outbox set status = 'failed', error = '寄出时中断：请到 Gmail「已寄出」确认有没有寄到，没有再重新寄'
    where status = 'sending' and picked_at < now() - interval '30 minutes';
  if p_notices then update public.mail_bridge set notice_pull_at = now() where id = 1; end if;
  update public.mail_notice_files f set data = null
    where f.data is not null and not exists (select 1 from public.mail_outbox o where o.notice_id = f.notice_id and o.status in ('queued', 'sending'));
  with pick as (
    select o.id from public.mail_outbox o where o.status = 'queued' and (p_notices or (o.kind <> 'notice' and o.notice_id is null)) order by (o.kind = 'notice'), o.id
    limit least(greatest(coalesce(p_limit, 0), 0), 20) for update skip locked
  ), upd as (
    update public.mail_outbox o set status = 'sending', picked_at = now() from pick where o.id = pick.id
    returning o.id, o.kind, o.ticket_id, o.center_id, o.notice_id, o.subject, o.body, o.to_addr, o.html
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'subject', u.subject, 'body', u.body, 'html', u.html,
           'thread_id', t.thread_id, 'to', coalesce(c.email, u.to_addr), 'notice_id', u.notice_id) order by u.id), '[]'::jsonb)
    into v_out
    from upd u left join public.mail_tickets t on u.kind = 'reply' and t.id = u.ticket_id
              left join public.mail_centers c on u.kind in ('new', 'notice') and c.id = u.center_id and c.active;
  return v_out;
end $$;
create or replace function public.mail_compose_retry(p_outbox bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.mail_outbox; keep boolean; nid bigint;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限寄信' using errcode = '42501'; end if;
  select * into o from public.mail_outbox where id = p_outbox and kind = 'compose' and status in ('failed', 'cancelled') for update;
  if not found then raise exception '找不到这封没寄出的新邮件' using errcode = '22023'; end if;
  if not exists (select 1 from public.mail_tickets t where t.id = o.ticket_id and t.thread_id like 'pending-%') then
    raise exception '这封新邮件已经寄出过了，请直接在工单回信' using errcode = '22023'; end if;
  if exists (select 1 from public.mail_outbox x where x.ticket_id = o.ticket_id and x.kind = 'compose' and x.status in ('queued', 'sending')) then
    raise exception '这张工单已经有一封在排队了' using errcode = '23505'; end if;
  keep := o.notice_id is not null and not exists (select 1 from public.mail_notice_files f where f.notice_id = o.notice_id and f.data is null);
  nid := case when keep then o.notice_id end;
  update public.mail_outbox set status = 'cancelled' where id = o.id and status = 'failed';
  insert into public.mail_outbox (kind, ticket_id, to_addr, notice_id, subject, body, html, agent) values ('compose', o.ticket_id, o.to_addr, nid, o.subject, o.body, o.html, o.agent);
  return jsonb_build_object('with_files', keep, 'had_files', o.notice_id is not null);
end $$;

-- 名单上没有邮箱的服务中心，海外客服在「未提交订单提醒」当场填（migration mail_center_email）
-- 名单还是老板管：只能补没有的，或改客服自己补的（added_by 有名字的）；老板给的邮箱改不了，也不能停用、删除
alter table public.mail_centers add column added_by text check (length(added_by) <= 60);
create function public.mail_center_email(p_code text, p_name text, p_email text, p_agent text, p_old text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(trim(coalesce(p_code, ''))); v_email text := lower(trim(coalesce(p_email, ''))); r public.mail_centers;
  v_by text := coalesce((select a.name from public.mail_agents a where a.name = p_agent and a.active), split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1));
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限改名单' using errcode = '42501'; end if;
  if v_code !~ '^[A-Z][0-9]{3,12}$' then raise exception '服务中心编号不对' using errcode = '22023'; end if;
  if v_email !~ '^[^@[:space:]<>,;"]+@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$' or length(v_email) > 200 then raise exception '邮箱格式不对' using errcode = '22023'; end if;
  if public.mail_is_blocked(v_email) then raise exception '这个邮箱已经封锁，不能加进名单' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('mail_center_email:' || v_code));   -- 两位客服同时填同一个中心：一个一个来
  if exists (select 1 from public.mail_centers c where upper(c.code) = v_code and (c.added_by is null or not c.active)) then
    raise exception '名单上已经有这个中心（或已停用），不能在这里改。请按「重新整理」，要改请找老板' using errcode = '23505'; end if;
  -- p_old：画面上看到的旧邮箱（新填的是空的）。跟云端不一样＝同事刚填过，不能悄悄盖掉
  if exists (select 1 from public.mail_centers c where upper(c.code) = v_code and lower(c.email) <> lower(trim(coalesce(p_old, '')))) then
    raise exception '同事刚填过这个中心的邮箱，先没有改。请按「重新整理」看过再改' using errcode = '22023'; end if;
  update public.mail_centers set email = v_email, added_by = v_by where upper(code) = v_code returning * into r;
  if not found then
    insert into public.mail_centers (code, name, email, added_by) values (v_code, left(coalesce(nullif(trim(p_name), ''), v_code), 120), v_email, coalesce(nullif(left(v_by, 60), ''), '客服')) returning * into r;
  end if;
  return jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'email', r.email, 'added_by', r.added_by);
end $$;
revoke execute on function public.mail_center_email(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.mail_center_email(text, text, text, text, text) to authenticated;
-- 老板改过邮箱的那一行，就算老板给的：客服不能再盖掉
create function public.mail_centers_owner() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.email is distinct from old.email and (select public.hq_role()) is distinct from 'os' then new.added_by := null; end if;
  return new;
end $$;
create trigger mail_centers_owner before update on public.mail_centers for each row execute function public.mail_centers_owner();

-- 回信要有负责人和服务类型；已解决的工单锁住，要继续就开一张接着的新工单（migration mail_ticket_follow）
-- prev_id：接着哪一张。每张最多只有一张接着它，按两次也不会开两张。
-- 重新开单时 Gmail 邮件串编号（thread_id）交给新工单，旧的改成 'old-<编号>-<原来的>'；旧信、旧备注留在旧工单不动
alter table public.mail_tickets add column prev_id bigint references public.mail_tickets(id) on delete set null;
create unique index mail_tickets_prev on public.mail_tickets (prev_id) where prev_id is not null;
-- 直接在 Gmail 寄的、以前没记名的信：同事事后补上是谁回的
alter table public.mail_messages add column agent text references public.mail_agents (name) on update cascade;

create function public.mail_ticket_follow(p_old bigint, p_agent text, p_status text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare o public.mail_tickets; v bigint;
begin
  -- 先锁信、再锁工单：跟 mail_bridge_done 同一个顺序，两边撞在一起才不会互相卡住
  perform 1 from public.mail_outbox x where x.ticket_id = p_old and x.status in ('queued', 'sending', 'failed') for update;
  select * into o from public.mail_tickets where id = p_old for update;
  select id into v from public.mail_tickets where prev_id = p_old;
  if v is not null then return v; end if;
  if o.status not in ('done', 'closed') then raise exception '这张工单刚被改回处理中，不用重新开单' using errcode = '22023'; end if;   -- 等锁的时候同事改了
  insert into public.mail_tickets (thread_id, subject, counterpart, counterpart_name, source, status, unread, priority, category, snippet, assignee, prev_id, last_at)
    values (case when o.source = 'manual' then 'manual-' else 'tmp-' end || gen_random_uuid(), o.subject, o.counterpart, o.counterpart_name, o.source, p_status, false, o.priority, o.category, o.snippet,
      (select a.name from public.mail_agents a where a.active and a.name in (p_agent, o.assignee) order by (a.name = p_agent) desc nulls last limit 1), o.id,
      case when p_status = 'new' then '-infinity'::timestamptz else now() end)
    returning id into v;
  update public.mail_tickets set unread = false where id = o.id;
  update public.mail_outbox set ticket_id = v where ticket_id = o.id and kind = 'reply' and status in ('queued', 'sending', 'failed');   -- 还没寄出去的、寄失败的回信跟着邮件串走
  if o.source = 'email' then
    update public.mail_tickets set thread_id = 'old-' || o.id || '-' || o.thread_id where id = o.id;
    update public.mail_tickets set thread_id = o.thread_id where id = v;
  end if;
  return v;
end $$;
revoke execute on function public.mail_ticket_follow(bigint, text, text) from public, anon, authenticated;

-- 客服按「重新开单」
create function public.mail_ticket_reopen(p_ticket bigint, p_agent text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare t public.mail_tickets;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限开工单' using errcode = '42501'; end if;
  select * into t from public.mail_tickets where id = p_ticket;
  if not found then raise exception '找不到这张工单' using errcode = '22023'; end if;
  if t.status not in ('done', 'closed') then raise exception '这张工单还没解决，直接处理就可以' using errcode = '22023'; end if;
  if t.source = 'email' and public.mail_is_blocked(t.counterpart) then raise exception '这个寄件人已封锁，要重新开单请先解封' using errcode = '42501'; end if;
  if t.thread_id like 'pending-%' then raise exception '这封新邮件没有寄出过，请重新写一封' using errcode = '22023'; end if;
  return public.mail_ticket_follow(p_ticket, p_agent, 'doing');
end $$;
revoke execute on function public.mail_ticket_reopen(bigint, text) from public, anon;
grant execute on function public.mail_ticket_reopen(bigint, text) to authenticated;

create function public.mail_message_by(p_id bigint, p_agent text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限' using errcode = '42501'; end if;
  if not exists (select 1 from public.mail_agents a where a.name = p_agent) then raise exception '客服名单上没有这个人' using errcode = '22023'; end if;
  if not exists (select 1 from public.mail_messages where id = p_id and direction = 'out') then raise exception '找不到这封寄出的信' using errcode = '22023'; end if;
  update public.mail_messages set agent = p_agent where id = p_id and (agent is null or (select public.hq_role()) = 'boss');   -- 登记过的只有老板能更正
  if not found then raise exception '这封已经登记过是谁回的，要更正请找老板' using errcode = '42501'; end if;
end $$;
revoke execute on function public.mail_message_by(bigint, text) from public, anon;
grant execute on function public.mail_message_by(bigint, text) to authenticated;

-- 已解决、已关闭：3 天内还能改状态，过了就锁住；已经有新工单接着的马上锁住（封锁寄件人时自动关掉的例外）。名字排在 mail_tickets_a_blocked 后面、mail_tickets_touch 前面
create function public.mail_tickets_locked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status in ('done', 'closed') and new.status <> old.status and coalesce((select public.hq_role()), '') in ('boss', 'os')
     and (exists (select 1 from public.mail_tickets x where x.prev_id = old.id) or old.solved_at < now() - interval '3 days')
     and not (new.status = 'closed' and new.source = 'email' and public.mail_is_blocked(new.counterpart)) then
    raise exception '这张工单已经解决超过 3 天，或已经有新工单接着，不能再改状态。要继续处理请按「重新开单」' using errcode = '42501'; end if;
  return new;
end $$;
revoke execute on function public.mail_tickets_locked() from public, anon, authenticated;
create trigger mail_tickets_b_locked before update on public.mail_tickets for each row execute function public.mail_tickets_locked();


-- 下面是改过的函数（整个重写）
CREATE OR REPLACE FUNCTION public.mail_bridge_push(p_key text, p_me text, p_threads jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  t jsonb; m jsonb; tid bigint; fresh boolean; d text; got int; n int := 0; v_me text := public.mail_addr(p_me); who text; at timestamptz; f text; nf int;
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  if v_me = '' or jsonb_typeof(p_threads) is distinct from 'array' or jsonb_array_length(p_threads) > 50 then
    raise exception 'bad payload' using errcode = '22023';
  end if;
  update public.mail_bridge set last_seen = now(), me = left(v_me, 200) where id = 1;
  for t in select value from jsonb_array_elements(p_threads) loop
    continue when coalesce(t ->> 'id', '') = '' or jsonb_typeof(t -> 'messages') is distinct from 'array';
    if not exists (select 1 from public.mail_tickets x where x.thread_id = left(t ->> 'id', 100))
       and not exists (select 1 from jsonb_array_elements(t -> 'messages') x
                       where public.mail_addr(x ->> 'from') <> v_me and not public.mail_is_auto(public.mail_addr(x ->> 'from')) and not public.mail_is_blocked(public.mail_addr(x ->> 'from'))) then
      continue when not exists (select 1 from jsonb_array_elements(t -> 'messages') x where public.mail_addr(x ->> 'from') <> v_me);
      update public.mail_bridge set skipped = skipped + 1,
          last_skipped_from = left((select public.mail_addr(x ->> 'from') from jsonb_array_elements(t -> 'messages') x
                                    where public.mail_addr(x ->> 'from') <> v_me limit 1), 200),
          last_skipped_at = now()
        where id = 1;
      continue;
    end if;
    insert into public.mail_tickets (thread_id, subject, last_at)
      values (left(t ->> 'id', 100), left(coalesce(t ->> 'subject', ''), 250), '-infinity')
      on conflict (thread_id) do update set thread_id = excluded.thread_id
      returning id, (xmax = 0) into tid, fresh;
    for m in select value from jsonb_array_elements(t -> 'messages') limit 50 loop
      continue when coalesce(m ->> 'id', '') = '';
      f := public.mail_addr(m ->> 'from');
      continue when f <> v_me and public.mail_is_system(f);
      d := case when f = v_me then 'out' else 'in' end;
      at := least(coalesce(nullif(m ->> 'date', '')::timestamptz, now()), now());
      nf := least(greatest(coalesce(case when m ->> 'files' ~ '^[0-9]{1,4}$' then (m ->> 'files')::int end, 0), 0), 20);
      insert into public.mail_messages (ticket_id, gmail_id, direction, from_addr, to_addr, body, sent_at, files)
        values (tid, left(m ->> 'id', 100), d, left(coalesce(m ->> 'from', ''), 300), left(coalesce(m ->> 'to', ''), 1000),
                left(coalesce(m ->> 'body', ''), 20000), at, nf)
        on conflict (gmail_id) do nothing;
      get diagnostics got = row_count;
      if got = 0 then
        update public.mail_messages set files = nf where gmail_id = left(m ->> 'id', 100) and files < nf and not files_closed;
        continue;
      end if;
      n := n + 1;
      -- 学员回复已解决／已关闭的工单：开一张接着的新工单，这封信放进新的；旧的不动。通知服务中心那种一开始就是已解决的（没有解决时间）照旧重新打开
      if d = 'in' and exists (select 1 from public.mail_tickets x where x.id = tid and x.status in ('done', 'closed') and x.solved_at is not null and not public.mail_is_blocked(x.counterpart)) then
        tid := public.mail_ticket_follow(tid, null, 'new');
        update public.mail_messages set ticket_id = tid where gmail_id = left(m ->> 'id', 100);
      end if;
      who := case when d = 'in' then m ->> 'from' else m ->> 'to' end;
      update public.mail_tickets set
        last_at = greatest(last_at, at),
        counterpart = case when counterpart = '' then left(public.mail_addr(who), 200) else counterpart end,
        counterpart_name = case when counterpart = '' then public.mail_name(who) else counterpart_name end,
        unread = unread or d = 'in',
        snippet = case when at >= last_at then left(regexp_replace(coalesce(m ->> 'body', ''), '\s+', ' ', 'g'), 160) else snippet end,
        status = case when d = 'in' and status in ('doing', 'done', 'closed') then 'waiting' else status end
      where id = tid;
    end loop;
    update public.mail_tickets set last_at = now() where id = tid and last_at = '-infinity';
    if fresh then
      update public.mail_tickets x set category = public.mail_guess_category(x.subject || ' ' || x.snippet),
          priority = public.mail_guess_priority(x.subject || ' ' || x.snippet)
        where x.id = tid;
    end if;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.mail_outbox_blocked()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k public.mail_tickets;
begin
  -- 先看身份：别的账号本来就不能写，不要让他从不同的错误讯息试出哪张工单被封锁
  if new.kind in ('reply', 'compose') and coalesce((select public.hq_role()), '') in ('boss', 'os')
     and exists (select 1 from public.mail_tickets t where t.id = new.ticket_id and public.mail_is_blocked(t.counterpart)) then
    raise exception '这个邮箱已封锁，不能寄信给他。要寄请先解封' using errcode = '42501'; end if;
  -- 没有负责人、没有服务类型、已经解决的，都不能寄（回信、新邮件、重寄都经过这里）
  if new.kind in ('reply', 'compose') and coalesce((select public.hq_role()), '') in ('boss', 'os') then
    select * into k from public.mail_tickets where id = new.ticket_id;
    if k.status in ('done', 'closed') then raise exception '这张工单已经解决，要寄信请先改回处理中（3 天内）或按「重新开单」' using errcode = '22023'; end if;
    if k.assignee is null then raise exception '还没有负责人，不能寄。请先在「工单资料」选负责人' using errcode = '22023'; end if;
    if k.category = '' then raise exception '还没选服务类型，不能寄。请先选服务类型' using errcode = '22023'; end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.mail_reply_send(p_ticket bigint, p_body text, p_files jsonb, p_html text, p_agent text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v bigint;
begin
  if coalesce((select public.hq_role()), '') in ('boss', 'os') and not exists (select 1 from public.mail_agents a where a.name = p_agent and a.active) then
    raise exception '请先在右上角「我是」选你是哪位客服，才知道是谁寄的' using errcode = '22023'; end if;
  -- 谁回信就由谁负责。放在排队之前：排队会查有没有负责人；后面任何一关不过，这里也一起退回
  update public.mail_tickets set assignee = p_agent where id = p_ticket and assignee is distinct from p_agent and coalesce((select public.hq_role()), '') in ('boss', 'os');
  v := public.mail_reply_queue(p_ticket, p_body, p_files);   -- 权限、封锁、负责人、服务类型、附件都由原本的函数查
  update public.mail_outbox set html = p_html, agent = (select a.name from public.mail_agents a where a.name = p_agent and a.active) where id = v;
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.mail_compose_send(p_to text, p_name text, p_subject text, p_body text, p_category text, p_priority text, p_agent text, p_files jsonb, p_html text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v bigint;
begin
  if coalesce((select public.hq_role()), '') in ('boss', 'os') and not exists (select 1 from public.mail_agents a where a.name = p_agent and a.active) then
    raise exception '请先在右上角「我是」选你是哪位客服，才知道是谁寄的' using errcode = '22023'; end if;
  v := public.mail_compose_queue(p_to, p_name, p_subject, p_body, p_category, p_priority, p_agent, p_files);
  update public.mail_outbox set html = p_html, agent = (select a.name from public.mail_agents a where a.name = p_agent and a.active) where ticket_id = v and kind = 'compose';
  return v;
end $function$;

-- 旧网页用的入口没有记是谁寄的：网页都改用 mail_reply_send、mail_compose_send 了，不再开放
revoke execute on function public.mail_reply_queue(bigint, text, jsonb) from authenticated;
revoke execute on function public.mail_compose_queue(text, text, text, text, text, text, text, jsonb) from authenticated;
-- 直接新增 mail_outbox 的旧路也收掉（不会记是谁寄的）
revoke insert on public.mail_outbox from authenticated;
revoke insert (kind, ticket_id, center_id, subject, body) on public.mail_outbox from authenticated;

-- 内部备注可以改：大家都能改任何一条，写明最后是谁改的（migration mail_note_edit）
-- 只走这个函数，不开放直接 update：不能改是谁写的、什么时候写的、换到别张工单
alter table public.mail_notes add column edited_by text references public.mail_agents (name) on update cascade, add column edited_at timestamptz;
create function public.mail_note_edit(p_id bigint, p_body text, p_agent text, p_was text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_agent text;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限改备注' using errcode = '42501'; end if;
  select a.name into v_agent from public.mail_agents a where a.name = p_agent and a.active;
  if v_agent is null and (select public.hq_role()) <> 'boss' then raise exception '请先在右上角「我是」选你是哪位客服，才知道是谁改的' using errcode = '22023'; end if;
  if coalesce(p_body, '') !~ '\S' or length(p_body) > 5000 then raise exception '备注要有内容，最多 5000 字' using errcode = '22023'; end if;
  update public.mail_notes set body = p_body, edited_by = v_agent, edited_at = now() where id = p_id and body = p_was;   -- 两个人同时改：后存的先看过新的内容，不会不知不觉盖掉
  if not found then
    if exists (select 1 from public.mail_notes where id = p_id) then raise exception '同事刚改过这条备注，请先看过新的内容再改' using errcode = '22023'; end if;
    raise exception '找不到这条备注' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.mail_note_edit(bigint, text, text, text) from public, anon;
grant execute on function public.mail_note_edit(bigint, text, text, text) to authenticated;
-- 改了也算有动静：同事的画面一分钟内会跟着更新
drop trigger mail_notes_touch on public.mail_notes;
create trigger mail_notes_touch after insert or update of body on public.mail_notes for each row execute function public.mail_notes_touch();

-- 工单连接（migration mail_ticket_links）：dup＝ticket_id 是重复的，并到 to_id；rel＝两张相关、各自处理；not＝看过了，不是同一件事（不再提示）
-- 两张之间最多一条；一张最多并到一张。信、备注都留在原来的工单，所以标错了可以取消
create table public.mail_links (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.mail_tickets(id) on delete cascade,
  to_id bigint not null references public.mail_tickets(id) on delete cascade,
  kind text not null check (kind in ('dup', 'rel', 'not')),
  was text,                                          -- 标成重复以前的状态：取消时改回去
  agent text references public.mail_agents (name) on update cascade,
  created_at timestamptz not null default now(),
  check (ticket_id <> to_id)
);
create unique index mail_links_pair on public.mail_links (least(ticket_id, to_id), greatest(ticket_id, to_id));
create unique index mail_links_dup on public.mail_links (ticket_id) where kind = 'dup';
create index mail_links_to on public.mail_links (to_id);
create index mail_links_agent on public.mail_links (agent);
alter table public.mail_links enable row level security;
revoke all on public.mail_links from public, anon, authenticated;
revoke all on sequence public.mail_links_id_seq from public, anon, authenticated;
grant select on public.mail_links to authenticated;
create policy mail_links_read on public.mail_links for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));

-- 重复的工单现在由哪一张处理：主工单解决后又开了新的，就跟着到新的
create function public.mail_ticket_home(p_id bigint) returns bigint language plpgsql stable security definer set search_path = '' as $$
declare v bigint := p_id; x bigint;
begin
  for i in 1..20 loop
    select l.to_id into x from public.mail_links l where l.ticket_id = v and l.kind = 'dup';
    if x is null and v <> p_id then select t.id into x from public.mail_tickets t where t.prev_id = v; end if;
    exit when x is null;
    v := x;
  end loop;
  return v;
end $$;
revoke execute on function public.mail_ticket_home(bigint) from public, anon, authenticated;

-- 寄件人就是主工单的学员，而且主工单最后来信的也是他（回信才不会寄给别人）
create function public.mail_dup_same(p_id bigint, p_from text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mail_links l where l.ticket_id = p_id and l.kind = 'dup')
     and exists (select 1 from public.mail_tickets h where h.id = public.mail_ticket_home(p_id) and lower(h.counterpart) = lower(p_from)
       and coalesce((select lower(public.mail_addr(m.from_addr)) from public.mail_messages m where m.ticket_id in (with recursive c(id, prev_id) as (select h.id, h.prev_id union select p.id, p.prev_id from public.mail_tickets p join c on p.id = c.prev_id) select c.id from c) and m.direction = 'in' order by m.sent_at desc, m.id desc limit 1), lower(p_from)) = lower(p_from))
$$;
revoke execute on function public.mail_dup_same(bigint, text) from public, anon, authenticated;

create function public.mail_link_add(p_ticket bigint, p_to bigint, p_kind text, p_agent text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare a public.mail_tickets; b public.mail_tickets; v_agent text; v_old text; v bigint;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限连接工单' using errcode = '42501'; end if;
  select x.name into v_agent from public.mail_agents x where x.name = p_agent and x.active;
  if v_agent is null and (select public.hq_role()) <> 'boss' then raise exception '请先在右上角「我是」选你是哪位客服，才知道是谁连接的' using errcode = '22023'; end if;
  if p_kind is null or p_kind not in ('dup', 'rel', 'not') then raise exception '不认识的连接方式' using errcode = '22023'; end if;
  if p_ticket = p_to then raise exception '不能连接自己，请选另一张' using errcode = '22023'; end if;
  perform 1 from public.mail_tickets where id in (p_ticket, p_to) order by id for update;
  select * into a from public.mail_tickets where id = p_ticket;
  select * into b from public.mail_tickets where id = p_to;
  if a.id is null or b.id is null then raise exception '找不到这张工单，请看一下编号' using errcode = '22023'; end if;
  select l.kind into v_old from public.mail_links l where least(l.ticket_id, l.to_id) = least(a.id, b.id) and greatest(l.ticket_id, l.to_id) = greatest(a.id, b.id);
  if v_old = 'dup' then raise exception '这两张已经标成重复了' using errcode = '22023'; end if;
  if v_old = 'rel' and p_kind <> 'dup' then raise exception '这两张已经连接了' using errcode = '22023'; end if;
  if p_kind = 'dup' then
    if exists (select 1 from public.mail_links l where l.ticket_id = a.id and l.kind = 'dup') then raise exception '这张已经标成重复，并到别张了' using errcode = '22023'; end if;
    if exists (select 1 from public.mail_links l where l.ticket_id = b.id and l.kind = 'dup') then raise exception '要留下来的那张自己也是重复的，请选它的主工单' using errcode = '22023'; end if;
    if b.status in ('done', 'closed') then raise exception '要留下来的那张已经结束了，请选还在处理的那张' using errcode = '22023'; end if;
    if a.source = 'email' and (b.source <> 'email' or a.counterpart = '' or lower(a.counterpart) <> lower(b.counterpart)) then
      raise exception '不是同一个邮箱，不能并成一张（怕看到别人的资料）。请改用「连接相关工单」' using errcode = '22023'; end if;
    if exists (select 1 from public.mail_tickets t where t.prev_id = a.id) then raise exception '这张已经有新工单接着，请用新的那张' using errcode = '22023'; end if;
    if a.thread_id like 'pending-%' or b.thread_id like 'pending-%'
       or exists (select 1 from public.mail_outbox o where o.ticket_id = a.id and o.kind in ('reply', 'compose') and o.status in ('queued', 'sending', 'failed')) then
      raise exception '还有信没寄出去，请等寄好，或处理寄失败的那封再标' using errcode = '22023'; end if;
    -- 已经并到这张的，一起改并到主工单
    delete from public.mail_links l where l.kind <> 'dup' and exists (select 1 from public.mail_links d where d.to_id = a.id and d.kind = 'dup'
      and least(l.ticket_id, l.to_id) = least(d.ticket_id, b.id) and greatest(l.ticket_id, l.to_id) = greatest(d.ticket_id, b.id));
    update public.mail_links set to_id = b.id where to_id = a.id and kind = 'dup';
  end if;
  delete from public.mail_links l where least(l.ticket_id, l.to_id) = least(a.id, b.id) and greatest(l.ticket_id, l.to_id) = greatest(a.id, b.id);
  if p_kind = 'dup' and a.status not in ('done', 'closed') then
    update public.mail_tickets set status = 'closed', unread = false where id = a.id;
    if a.unread then update public.mail_tickets set unread = true where id = b.id; end if;   -- 重复那张有没看过的信：改在主工单亮着
    if a.status in ('new', 'waiting') and b.status = 'doing' then update public.mail_tickets set status = 'waiting' where id = b.id; end if;   -- 重复那张还没回：主工单要回到「待我处理」
    v_old := a.status; else v_old := null;
  end if;
  insert into public.mail_links (ticket_id, to_id, kind, was, agent) values (a.id, b.id, p_kind, v_old, v_agent) returning id into v;
  if p_kind <> 'not' then update public.mail_tickets set updated_at = now() where id in (a.id, b.id); end if;   -- 同事的画面跟着更新
  return v;
end $$;
revoke execute on function public.mail_link_add(bigint, bigint, text, text) from public, anon;
grant execute on function public.mail_link_add(bigint, bigint, text, text) to authenticated;

-- 取消连接。重复的：3 天内会改回原来的状态（回 true）；超过就只取消，要继续就重新开单
create function public.mail_link_remove(p_id bigint, p_agent text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare l public.mail_links; back boolean := false;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限取消连接' using errcode = '42501'; end if;
  if (select public.hq_role()) <> 'boss' and not exists (select 1 from public.mail_agents x where x.name = p_agent and x.active) then
    raise exception '请先在右上角「我是」选你是哪位客服' using errcode = '22023'; end if;
  perform 1 from public.mail_tickets t join public.mail_links k on t.id in (k.ticket_id, k.to_id) where k.id = p_id order by t.id for update of t;
  delete from public.mail_links where id = p_id returning * into l;
  if l.id is null then raise exception '这个连接已经取消了' using errcode = '22023'; end if;
  if l.kind = 'dup' and l.was is not null then
    update public.mail_tickets t set status = l.was where t.id = l.ticket_id and t.status = 'closed' and t.solved_at > now() - interval '3 days'
      and not (t.source = 'email' and public.mail_is_blocked(t.counterpart))
      and not exists (select 1 from public.mail_tickets x where x.prev_id = t.id);   -- 已经有新工单接着：只取消连接
    back := found;
  end if;
  update public.mail_tickets set updated_at = now() where id in (l.ticket_id, l.to_id);
  return back;
end $$;
revoke execute on function public.mail_link_remove(bigint, text) from public, anon;
grant execute on function public.mail_link_remove(bigint, text) to authenticated;

-- 标成重复的：不能自己改回来、不能重新开单，要先取消重复
create or replace function public.mail_tickets_locked() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status in ('done', 'closed') and new.status <> old.status and coalesce((select public.hq_role()), '') in ('boss', 'os')
     and (exists (select 1 from public.mail_tickets x where x.prev_id = old.id) or old.solved_at < now() - interval '3 days')
     and not (new.status = 'closed' and new.source = 'email' and public.mail_is_blocked(new.counterpart)) then
    raise exception '这张工单已经解决超过 3 天，或已经有新工单接着，不能再改状态。要继续处理请按「重新开单」' using errcode = '42501'; end if;
  if old.status in ('done', 'closed') and new.status not in ('done', 'closed') and coalesce((select public.hq_role()), '') in ('boss', 'os')
     and exists (select 1 from public.mail_links l where l.ticket_id = old.id and l.kind = 'dup') then
    raise exception '这张标成重复了，请到主工单处理，或先取消重复' using errcode = '42501'; end if;
  return new;
end $$;
create or replace function public.mail_ticket_reopen(p_ticket bigint, p_agent text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare t public.mail_tickets;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限开工单' using errcode = '42501'; end if;
  select * into t from public.mail_tickets where id = p_ticket;
  if not found then raise exception '找不到这张工单' using errcode = '22023'; end if;
  if t.status not in ('done', 'closed') then raise exception '这张工单还没解决，直接处理就可以' using errcode = '22023'; end if;
  if exists (select 1 from public.mail_links l where l.ticket_id = p_ticket and l.kind = 'dup') then raise exception '这张标成重复了，请到主工单处理，或先取消重复' using errcode = '22023'; end if;
  if t.source = 'email' and public.mail_is_blocked(t.counterpart) then raise exception '这个寄件人已封锁，要重新开单请先解封' using errcode = '42501'; end if;
  if t.thread_id like 'pending-%' then raise exception '这封新邮件没有寄出过，请重新写一封' using errcode = '22023'; end if;
  return public.mail_ticket_follow(p_ticket, p_agent, 'doing');
end $$;

-- 下面是改过的函数（整个重写）
CREATE OR REPLACE FUNCTION public.mail_bridge_push(p_key text, p_me text, p_threads jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  t jsonb; m jsonb; tid bigint; fresh boolean; d text; got int; n int := 0; v_me text := public.mail_addr(p_me); who text; at timestamptz; f text; nf int;
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  if v_me = '' or jsonb_typeof(p_threads) is distinct from 'array' or jsonb_array_length(p_threads) > 50 then
    raise exception 'bad payload' using errcode = '22023';
  end if;
  update public.mail_bridge set last_seen = now(), me = left(v_me, 200) where id = 1;
  for t in select value from jsonb_array_elements(p_threads) loop
    continue when coalesce(t ->> 'id', '') = '' or jsonb_typeof(t -> 'messages') is distinct from 'array';
    if not exists (select 1 from public.mail_tickets x where x.thread_id = left(t ->> 'id', 100))
       and not exists (select 1 from jsonb_array_elements(t -> 'messages') x
                       where public.mail_addr(x ->> 'from') <> v_me and not public.mail_is_auto(public.mail_addr(x ->> 'from')) and not public.mail_is_blocked(public.mail_addr(x ->> 'from'))) then
      continue when not exists (select 1 from jsonb_array_elements(t -> 'messages') x where public.mail_addr(x ->> 'from') <> v_me);
      update public.mail_bridge set skipped = skipped + 1,
          last_skipped_from = left((select public.mail_addr(x ->> 'from') from jsonb_array_elements(t -> 'messages') x
                                    where public.mail_addr(x ->> 'from') <> v_me limit 1), 200),
          last_skipped_at = now()
        where id = 1;
      continue;
    end if;
    insert into public.mail_tickets (thread_id, subject, last_at)
      values (left(t ->> 'id', 100), left(coalesce(t ->> 'subject', ''), 250), '-infinity')
      on conflict (thread_id) do update set thread_id = excluded.thread_id
      returning id, (xmax = 0) into tid, fresh;
    for m in select value from jsonb_array_elements(t -> 'messages') limit 50 loop
      continue when coalesce(m ->> 'id', '') = '';
      select x.id into tid from public.mail_tickets x where x.thread_id = left(t ->> 'id', 100);   -- 每封都从这个邮件串的工单算起：上一封可能搬去主工单了，这一封不一定是同一个人
      f := public.mail_addr(m ->> 'from');
      continue when f <> v_me and public.mail_is_system(f);
      d := case when f = v_me then 'out' else 'in' end;
      at := least(coalesce(nullif(m ->> 'date', '')::timestamptz, now()), now());
      nf := least(greatest(coalesce(case when m ->> 'files' ~ '^[0-9]{1,4}$' then (m ->> 'files')::int end, 0), 0), 20);
      insert into public.mail_messages (ticket_id, gmail_id, direction, from_addr, to_addr, body, sent_at, files)
        values (tid, left(m ->> 'id', 100), d, left(coalesce(m ->> 'from', ''), 300), left(coalesce(m ->> 'to', ''), 1000),
                left(coalesce(m ->> 'body', ''), 20000), at, nf)
        on conflict (gmail_id) do nothing;
      get diagnostics got = row_count;
      if got = 0 then
        update public.mail_messages set files = nf where gmail_id = left(m ->> 'id', 100) and files < nf and not files_closed;
        continue;
      end if;
      n := n + 1;
      -- 学员回复标成重复的那张：信放进留下来处理的主工单。只有同一个学员才搬：桥回信是回给主工单邮件串里最后来信的人，
      -- 别人（被抄送、转寄的）的信搬过去，答复会寄错人；那种就照旧，下面会接着重复那张开新工单
      if d = 'in' and public.mail_dup_same(tid, f) then
        tid := public.mail_ticket_home(tid);
        update public.mail_messages set ticket_id = tid where gmail_id = left(m ->> 'id', 100);
      end if;
      -- 学员回复已解决／已关闭的工单：开一张接着的新工单，这封信放进新的；旧的不动。通知服务中心那种一开始就是已解决的（没有解决时间）照旧重新打开
      if d = 'in' and exists (select 1 from public.mail_tickets x where x.id = tid and x.status in ('done', 'closed') and x.solved_at is not null and not public.mail_is_blocked(x.counterpart)) then
        tid := public.mail_ticket_follow(tid, null, 'new');
        update public.mail_messages set ticket_id = tid where gmail_id = left(m ->> 'id', 100);
      end if;
      who := case when d = 'in' then m ->> 'from' else m ->> 'to' end;
      update public.mail_tickets set
        last_at = greatest(last_at, at),
        counterpart = case when counterpart = '' then left(public.mail_addr(who), 200) else counterpart end,
        counterpart_name = case when counterpart = '' then public.mail_name(who) else counterpart_name end,
        unread = unread or d = 'in',
        snippet = case when at >= last_at then left(regexp_replace(coalesce(m ->> 'body', ''), '\s+', ' ', 'g'), 160) else snippet end,
        status = case when d = 'in' and status in ('doing', 'done', 'closed') then 'waiting' else status end
      where id = tid;
    end loop;
    update public.mail_tickets set last_at = now() where id = tid and last_at = '-infinity';
    if fresh then
      update public.mail_tickets x set category = public.mail_guess_category(x.subject || ' ' || x.snippet),
          priority = public.mail_guess_priority(x.subject || ' ' || x.snippet)
        where x.id = tid;
    end if;
  end loop;
  return n;
end $function$;

-- 设定的开关，全部海外客服共用。现在只有一个：ai = 工单的「AI 帮你看」
create table public.mail_settings (
  key text primary key,
  enabled boolean not null,
  agent text check (agent is null or length(agent) <= 60),
  updated_at timestamptz not null default now()
);
insert into public.mail_settings (key, enabled) values ('ai', true);
alter table public.mail_settings enable row level security;
revoke all on public.mail_settings from anon, authenticated;
grant select, update (enabled, agent) on public.mail_settings to authenticated;
create policy mail_settings_read on public.mail_settings for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));
create policy mail_settings_edit on public.mail_settings for update to authenticated using ((select public.hq_role()) in ('boss', 'os')) with check ((select public.hq_role()) in ('boss', 'os'));
create function public.mail_settings_touch() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at := now(); return new; end $$;
create trigger mail_settings_touch before update on public.mail_settings for each row execute function public.mail_settings_touch();

-- 转交工单（migration mail_ticket_transfer）：换负责人，留记录，接手的人会收到提醒；seen_at＝他看到了
create table public.mail_transfers (
  id bigint generated always as identity primary key,
  ticket_id bigint not null references public.mail_tickets(id) on delete cascade,
  from_agent text check (from_agent is null or length(from_agent) <= 60),        -- 原本的负责人，没有人就空的
  to_agent text not null references public.mail_agents (name) on update cascade,
  by_agent text references public.mail_agents (name) on update cascade,          -- 谁按的；空的＝老板
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index mail_transfers_ticket on public.mail_transfers (ticket_id, id desc);
create index mail_transfers_to on public.mail_transfers (to_agent);
create index mail_transfers_by on public.mail_transfers (by_agent);
alter table public.mail_transfers enable row level security;
revoke all on public.mail_transfers from public, anon, authenticated;
revoke all on sequence public.mail_transfers_id_seq from public, anon, authenticated;
grant select on public.mail_transfers to authenticated;
create policy mail_transfers_read on public.mail_transfers for select to authenticated using ((select public.hq_role()) in ('boss', 'os'));

-- p_was：画面上看到的负责人。刚被别人换掉就不转，免得盖掉
create function public.mail_ticket_transfer(p_ticket bigint, p_to text, p_agent text, p_note text, p_was text) returns bigint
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
  if t.assignee = p_to then raise exception '这张已经是 % 负责了', p_to using errcode = '22023'; end if;
  if t.assignee is distinct from nullif(p_was, '') then raise exception '负责人刚刚换成了 %，请看过再决定要不要转', coalesce(t.assignee, '未指派') using errcode = '22023'; end if;
  update public.mail_tickets set assignee = p_to where id = t.id;
  insert into public.mail_transfers (ticket_id, from_agent, to_agent, by_agent, note) values (t.id, t.assignee, p_to, v_by, btrim(coalesce(p_note, ''))) returning id into v;
  return v;
end $$;
revoke execute on function public.mail_ticket_transfer(bigint, text, text, text, text) from public, anon;
grant execute on function public.mail_ticket_transfer(bigint, text, text, text, text) to authenticated;

-- 接手的人看到了：只有转给他的才记
create function public.mail_transfer_seen(p_ids bigint[], p_agent text) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限' using errcode = '42501'; end if;
  update public.mail_transfers set seen_at = now() where id = any (p_ids) and to_agent = p_agent and seen_at is null;
  get diagnostics n = row_count; return n;
end $$;
revoke execute on function public.mail_transfer_seen(bigint[], text) from public, anon;
grant execute on function public.mail_transfer_seen(bigint[], text) to authenticated;

-- 附件都在页面里看得到（migration mail_files_on_demand）：Gmail 是仓库，云端只是暂存。
-- 满了先清最久没人看的内容，不再挡新的；没有内容的，页面按一下就叫桥再传一次。超过 5 MB 的分段传（最多 25 MB）
alter table public.mail_files add column parts smallint not null default 0 check (parts between 0 and 20);   -- 0＝内容在 data；其他＝分几段放在 mail_file_parts
alter table public.mail_files add column wanted_at timestamptz;   -- 有值＝在等桥传（还没传完的分段也算）
alter table public.mail_files add column used_at timestamptz;     -- 最后一次有人看；清空间时先清最久没看的
alter table public.mail_files alter column data set storage external;   -- 照片、PDF 压不小，不浪费时间压
create index mail_files_wanted on public.mail_files (message_id) where wanted_at is not null;
create table public.mail_file_parts (
  file_id bigint not null references public.mail_files(id) on delete cascade,
  n smallint not null check (n between 0 and 19),
  data bytea not null check (octet_length(data) <= 5242880),
  primary key (file_id, n)
);
alter table public.mail_file_parts alter column data set storage external;
alter table public.mail_file_parts enable row level security;   -- 没有规则：只有下面的函数读得到
revoke all on public.mail_file_parts from public, anon, authenticated;
grant select (parts, wanted_at) on public.mail_files to authenticated;

-- 空出 p_need 这么多位置：全部内容合计最多 200 MB（免费方案整个资料库 500 MB，超过会不能写；清掉的内容要等资料库自己回收才真的空出来，所以留一半）。p_keep 正在传的那个不清
create function public.mail_files_room(p_need bigint, p_keep bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v bigint; f record;
begin
  select coalesce((select sum(octet_length(data)) from public.mail_files), 0) + coalesce((select sum(octet_length(data)) from public.mail_file_parts), 0) + p_need - 200 * 1048576 into v;
  if v <= 0 then return; end if;
  for f in select x.id, coalesce(octet_length(x.data), 0) + coalesce((select sum(octet_length(p.data)) from public.mail_file_parts p where p.file_id = x.id), 0) sz
           from public.mail_files x where x.id is distinct from p_keep and (x.data is not null or x.parts > 0) order by coalesce(x.used_at, x.created_at), x.id loop
    delete from public.mail_file_parts where file_id = f.id;
    update public.mail_files set data = null, parts = 0, note = '内容先收起来了' where id = f.id;
    v := v - f.sz; exit when v <= 0;
  end loop;
end $$;
revoke execute on function public.mail_files_room(bigint, bigint) from public, anon, authenticated;

-- 页面：这个附件没有内容，叫桥再传一次。回 true＝已经有内容，直接看
create function public.mail_file_want(p_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare f public.mail_files;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限看附件' using errcode = '42501'; end if;
  select * into f from public.mail_files where id = p_id for update;
  if f.id is null then raise exception '找不到这个附件' using errcode = '22023'; end if;
  if f.data is not null or f.parts > 0 then return true; end if;
  if f.wanted_at is null and (select count(*) from public.mail_files where wanted_at is not null) >= 60 then
    raise exception '等着传的附件太多了，请等前面的传好' using errcode = '54000'; end if;
  update public.mail_files set wanted_at = now() where id = p_id;
  update public.mail_messages set files_closed = false where id = f.message_id;
  return false;
end $$;
-- 页面：大档一段一段拿
create function public.mail_file_part(p_id bigint, p_n int) returns text
language sql stable security definer set search_path = '' as $$
  select case when (select public.hq_role()) in ('boss', 'os') then
    (select translate(encode(p.data, 'base64'), E'\n', '') from public.mail_file_parts p join public.mail_files f on f.id = p.file_id where f.id = p_id and f.parts > 0 and p.n = p_n) end
$$;
-- 页面：有人看过，清空间时排后面
create function public.mail_file_used(p_id bigint) returns void
language sql security definer set search_path = '' as $$
  update public.mail_files set used_at = now() where id = p_id and (select public.hq_role()) in ('boss', 'os') and coalesce(used_at, '-infinity') < now() - interval '1 hour'
$$;
revoke execute on function public.mail_file_want(bigint), public.mail_file_part(bigint, int), public.mail_file_used(bigint) from public, anon;
grant execute on function public.mail_file_want(bigint), public.mail_file_part(bigint, int), public.mail_file_used(bigint) to authenticated;

-- 自动传的一天上限：同一个寄件人 80 MB、全部人合计 120 MB（换很多地址乱寄也挤不掉别人的）。超过就只记档名，要看时按一下再拿。
-- 被收起来的也照算，不然上限会自己归零；客服按了才拿的也算
create function public.mail_files_many(p_who text, p_size bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(f.size) filter (where public.mail_addr(m.from_addr) = p_who), 0) + p_size > 80 * 1048576 or coalesce(sum(f.size), 0) + p_size > 120 * 1048576
    from public.mail_files f join public.mail_messages m on m.id = f.message_id
    where f.created_at > now() - interval '1 day' and f.note is distinct from '今天的附件很多，要看时再拿' and f.size <= 26214400
$$;
revoke execute on function public.mail_files_many(text, bigint) from public, anon, authenticated;

create or replace function public.mail_bridge_files_needed(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  delete from public.mail_file_parts p using public.mail_files f where f.id = p.file_id and f.wanted_at is null and coalesce(f.used_at, f.created_at) < now() - interval '90 days';
  update public.mail_files set data = null, parts = 0, note = '超过 90 天没人看，内容先收起来了'
    where (data is not null or parts > 0) and wanted_at is null and coalesce(used_at, created_at) < now() - interval '90 days';
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.gmail_id, 'want', x.w,
      'have', coalesce((select jsonb_agg(f.idx order by f.idx) from public.mail_files f where f.message_id = x.id and f.wanted_at is null), '[]'::jsonb)) order by x.w desc, x.id)
    from (select m.id, m.gmail_id, exists (select 1 from public.mail_files f where f.message_id = m.id and f.wanted_at is not null) w from public.mail_messages m
          where m.files > 0 and not m.files_closed
            and m.files > (select count(*) from public.mail_files f where f.message_id = m.id and f.wanted_at is null)
          order by w desc, m.id limit 10) x), '[]'::jsonb);   -- 有人在等的先传
end $$;

create or replace function public.mail_bridge_attach(p_key text, p_gmail_id text, p_idx int, p_name text, p_mime text, p_size int, p_data text, p_note text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare mid bigint; nf int; who text; bin bytea; v_note text := left(p_note, 200); old public.mail_files;
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  select id, files, public.mail_addr(from_addr) into mid, nf, who from public.mail_messages where gmail_id = p_gmail_id;
  if mid is null or p_idx is null or p_idx < 0 or p_idx >= nf then raise exception 'bad attachment' using errcode = '22023'; end if;
  select * into old from public.mail_files where message_id = mid and idx = p_idx;
  if old.id is not null and old.wanted_at is null then return false; end if;   -- 收过了
  delete from public.mail_file_parts where file_id = old.id;   -- 分段传到一半改成只记原因
  if p_data is not null then
    if length(p_data) > 7000000 then raise exception 'attachment too big' using errcode = '22023'; end if;
    if old.id is null and public.mail_files_many(who, length(p_data) * 3 / 4) then
      v_note := '今天的附件很多，要看时再拿';
    else
      bin := decode(p_data, 'base64');
      perform public.mail_files_room(octet_length(bin), old.id);
    end if;
  end if;
  insert into public.mail_files (message_id, idx, name, mime, size, data, note)
    values (mid, p_idx, coalesce(public.mail_file_name(p_name), '附件' || (p_idx + 1)),
            case when lower(coalesce(p_mime, '')) ~ '^[a-z0-9.+-]{1,40}/[a-z0-9.+-]{1,60}$' then lower(p_mime) else 'application/octet-stream' end,
            greatest(coalesce(p_size, octet_length(bin), 0), 0), bin, case when bin is null then coalesce(v_note, '没有内容') end)
    on conflict (message_id, idx) do update set data = excluded.data, note = excluded.note, parts = 0, wanted_at = null, used_at = now(),
      name = case when excluded.data is null then public.mail_files.name else excluded.name end, mime = excluded.mime, size = greatest(excluded.size, public.mail_files.size)
      where public.mail_files.wanted_at is not null;
  return found;
end $$;

-- 桥一段一段传大档（每段最多 5 MB）。没传完的一直是「在等」，断了下次从第 0 段重来
create function public.mail_bridge_part(p_key text, p_gmail_id text, p_idx int, p_name text, p_mime text, p_size int, p_part int, p_parts int, p_data text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare mid bigint; nf int; who text; many boolean; f public.mail_files; bin bytea;
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  select id, files, public.mail_addr(from_addr) into mid, nf, who from public.mail_messages where gmail_id = p_gmail_id;
  if mid is null or p_idx is null or p_idx < 0 or p_idx >= nf or p_parts is null or p_parts not between 1 and 20 or p_part is null or p_part not between 0 and p_parts - 1
     or p_data is null or length(p_data) > 7000000 or coalesce(p_size, 0) not between 1 and 26214400 then raise exception 'bad attachment' using errcode = '22023'; end if;
  select * into f from public.mail_files where message_id = mid and idx = p_idx for update;
  if f.id is not null and f.wanted_at is null then return false; end if;   -- 收过了
  if p_part = 0 then
    if f.id is null then
      many := public.mail_files_many(who, p_size);
      insert into public.mail_files (message_id, idx, name, mime, size, note, wanted_at) values (mid, p_idx, coalesce(public.mail_file_name(p_name), '附件' || (p_idx + 1)),
        case when lower(coalesce(p_mime, '')) ~ '^[a-z0-9.+-]{1,40}/[a-z0-9.+-]{1,60}$' then lower(p_mime) else 'application/octet-stream' end, p_size, case when many then '今天的附件很多，要看时再拿' else '还在传' end, case when many then null else now() end) returning * into f;
      if many then return false; end if;   -- 只记档名，桥就不传后面几段
    else
      delete from public.mail_file_parts where file_id = f.id;
      update public.mail_files set name = coalesce(public.mail_file_name(p_name), name), size = p_size where id = f.id;
    end if;
    perform public.mail_files_room(p_size, f.id);
  elsif f.id is null then raise exception 'bad attachment' using errcode = '22023'; end if;
  bin := decode(p_data, 'base64');
  insert into public.mail_file_parts (file_id, n, data) values (f.id, p_part, bin) on conflict (file_id, n) do update set data = excluded.data;
  if p_part = p_parts - 1 then
    if (select count(*) from public.mail_file_parts where file_id = f.id) <> p_parts or (select sum(octet_length(data)) from public.mail_file_parts where file_id = f.id) <> p_size then
      raise exception 'attachment incomplete' using errcode = '22023'; end if;
    update public.mail_files set data = null, parts = p_parts, note = null, wanted_at = null, used_at = case when note is distinct from '还在传' then now() end where id = f.id;
  end if;
  return true;
end $$;
revoke execute on function public.mail_bridge_part(text, text, int, text, text, int, int, int, text) from public, authenticated;
grant execute on function public.mail_bridge_part(text, text, int, text, text, int, int, int, text) to anon;

create or replace function public.mail_bridge_files_done(p_key text, p_gmail_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mail_bridge_ok(p_key) then raise exception 'bridge key rejected' using errcode = '42501'; end if;
  insert into public.mail_files (message_id, idx, name, size, note)
    select m.id, g, '附件' || (g + 1), 0, '没传上来'
    from public.mail_messages m, generate_series(0, m.files - 1) g
    where m.gmail_id = p_gmail_id and not m.files_closed
    on conflict (message_id, idx) do nothing;
  -- 桥传到一半才有人按「拿过来」：这次还没轮到，先不关，下次再传
  if exists (select 1 from public.mail_files f join public.mail_messages m on m.id = f.message_id where m.gmail_id = p_gmail_id and f.wanted_at > now() - interval '5 minutes') then return; end if;
  -- 有人在等、桥却说处理完了：Gmail 里拿不到（信可能删了）
  delete from public.mail_file_parts p using public.mail_files f, public.mail_messages m where p.file_id = f.id and m.id = f.message_id and m.gmail_id = p_gmail_id and f.wanted_at is not null;
  update public.mail_files f set wanted_at = null, note = '现在拿不到：信可能已经删掉，或 Gmail 一时出错' from public.mail_messages m where m.id = f.message_id and m.gmail_id = p_gmail_id and f.wanted_at is not null;
  update public.mail_messages set files_closed = true where gmail_id = p_gmail_id;
end $$;

-- 快一点（migration mail_quick）：桥交网址时顺便说会不会「快看一次」
create function public.mail_bridge_hello(p_key text, p_url text, p_quick boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.mail_bridge_hello(p_key, p_url);   -- 钥匙、网址都由它查
  update public.mail_bridge set quick = coalesce(p_quick, false) where id = 1;
end $$;
revoke execute on function public.mail_bridge_hello(text, text, boolean) from public, authenticated;
grant execute on function public.mail_bridge_hello(text, text, boolean) to anon;

-- 开着页面的人每几秒问一次：sig 变了才要重新整理；poke = 轮到你去叫 Gmail 快看一次。
-- 有信等着寄：约 4 秒叫一次（最多 10 分钟）；平常约 15 秒一次，而且要有人在用（p_look）
create function public.mail_pulse(p_look boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare hot boolean; go boolean := false;
begin
  if coalesce((select public.hq_role()), '') not in ('boss', 'os') then raise exception '没有权限' using errcode = '42501'; end if;
  hot := exists (select 1 from public.mail_outbox where status = 'queued' and created_at > now() - interval '10 minutes');
  if hot or p_look then
    update public.mail_bridge set poke_at = now() where id = 1 and quick and web_url is not null
      and coalesce(poke_at, '-infinity') < now() - case when hot then interval '4 seconds' else interval '14 seconds' end;
    go := found;
  end if;
  return jsonb_build_object('poke', go, 'sig', md5(concat_ws('|',
    (select max(updated_at) from public.mail_tickets), (select count(*) from public.mail_tickets), (select max(id) from public.mail_messages),
    (select max(id) from public.mail_notes), (select max(id) from public.mail_transfers), (select max(sent_at) from public.mail_outbox),
    (select string_agg(id || status, ',' order by id) from public.mail_outbox where status in ('queued', 'sending', 'failed')))));
end $$;
revoke execute on function public.mail_pulse(boolean) from public, anon;
grant execute on function public.mail_pulse(boolean) to authenticated;

-- 设定可以改的多一点（migration mail_settings_edit）
-- ① 服务类型可以改名：工单上存的是名称，所以改名时全部工单在同一次一起换（不算「有跟进」，更新时间不动）
create or replace function public.mail_categories_lock() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.name := btrim(new.name, E' \t\r\n　');
  if length(new.name) not between 1 and 20 or new.name in ('-', '未分类') then
    raise exception '名称要 1 到 20 个字，也不能叫「未分类」' using errcode = '22023'; end if;
  return new;
end $$;
drop trigger if exists mail_categories_lock on public.mail_categories;
create trigger mail_categories_lock before insert or update of name on public.mail_categories for each row execute function public.mail_categories_lock();
create function public.mail_categories_rename() returns trigger
language plpgsql security definer set search_path = '' as $$   -- 谁能改名由 mail_categories 的权限管；这里只是把工单跟着换
begin
  perform set_config('mail.keep_updated', '1', true);
  update public.mail_tickets set category = new.name where category = old.name;
  perform set_config('mail.keep_updated', '', true);
  return null;
end $$;
revoke execute on function public.mail_categories_rename() from public, anon, authenticated;
create trigger mail_categories_rename after update of name on public.mail_categories for each row when (new.name is distinct from old.name) execute function public.mail_categories_rename();
-- 同事的网页还开着旧名称：选了旧的就挡下，不然那张工单会挂着一个已经不存在的类型
create function public.mail_tickets_category() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.category <> '' and not exists (select 1 from public.mail_categories c where c.name = new.category) then
    raise exception '「%」这个服务类型刚改了名称，请重新整理网页再选', new.category using errcode = '22023'; end if;
  return new;
end $$;
revoke execute on function public.mail_tickets_category() from public, anon, authenticated;
create trigger mail_tickets_category before update of category on public.mail_tickets for each row when (new.category is distinct from old.category) execute function public.mail_tickets_category();

-- ② 封锁名单的备注可以改（邮箱不能改：封错就解除再封）
grant update (note) on public.mail_blocked to authenticated;
create policy mail_blocked_note on public.mail_blocked for update to authenticated using ((select public.hq_role()) in ('boss', 'os')) with check ((select public.hq_role()) in ('boss', 'os'));
