-- Só qualifica (iGUi, 17/12/2026): a IA faz as perguntas e passa o lead à consultora;
-- o passado é o qualificado. Qualificados (passados ÷ quem respondeu) no lugar de MQL e
-- Convertido no dash; funil Leads, Interação, Qualificados.
alter table public.wa_member_dashboard_access
  add column if not exists funil_qualifica boolean not null default false;

update public.wa_member_dashboard_access set funil_qualifica = true where uchat_workspace_id = '350859';
