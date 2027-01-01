-- Só qualifica: quem recebe o lead passado também pode ser o consultor (01/01/2027).
-- Showa Nature passa ao consultor; iGUi segue à consultora (padrão) e AX7 ao corretor.
alter table public.wa_member_dashboard_access
  drop constraint if exists wa_member_dashboard_access_quem_recebe_check;

alter table public.wa_member_dashboard_access
  add constraint wa_member_dashboard_access_quem_recebe_check
  check (quem_recebe is null or quem_recebe in ('consultora', 'consultor', 'corretor'));

update public.wa_member_dashboard_access set quem_recebe = 'consultor' where uchat_workspace_id = '323753';
