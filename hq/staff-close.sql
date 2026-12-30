-- 关掉共用的海外户口（migration hq_shared_os_closed）。另放一个档案：六位客服的户口都登得进去以后才跑，不要跟 staff.sql 一起。
-- hq_accounts 也要删，不然用旧密码登入会自动重新建回来；角色改成 closed，「离职 → 恢复」也打不开
delete from auth.sessions where user_id in (select u.id from auth.users u join public.hq_accounts h on h.account = u.raw_app_meta_data ->> 'account' where h.role = 'os');
update auth.users u set raw_app_meta_data = u.raw_app_meta_data || '{"role":"closed"}'::jsonb, banned_until = now() + interval '100 years'
  from public.hq_accounts h where h.role = 'os' and h.account = u.raw_app_meta_data ->> 'account';
delete from public.hq_accounts where role = 'os';
