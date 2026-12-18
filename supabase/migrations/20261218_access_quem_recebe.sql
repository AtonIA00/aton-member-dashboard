-- Só qualifica: quem recebe o lead passado, para o texto do dash (18/12/2026).
-- iGUi passa à consultora (padrão); AX7 passa ao corretor (rodízio entre Machado e Gilberto).
alter table public.wa_member_dashboard_access
  add column if not exists quem_recebe text
  check (quem_recebe is null or quem_recebe in ('consultora', 'corretor'));

update public.wa_member_dashboard_access set quem_recebe = 'corretor' where uchat_workspace_id = '352229';
