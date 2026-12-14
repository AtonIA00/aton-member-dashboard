-- Campanhas de retarget por conta de anúncios (14/12/2026, Murillo).
--
-- Retarget fala com quem já é lead: não traz lead novo, então não é custo de
-- captação. O id da campanha vai em campanhas_excluidas (sai do custo da
-- esteira) e aqui (painel do retarget, getRetargetForWorkspace em
-- lib/meta-ads.ts). Só ID de campanha: o filtro da Meta é por campaign.id.
-- Primeiro uso: Aton Launch (workspace 347131), "RETARGET DOCS" de 14/12.

alter table public.wa_meta_ads_accounts
  add column if not exists campanhas_retarget text[];

comment on column public.wa_meta_ads_accounts.campanhas_retarget is
  'IDs das campanhas de retarget de quem já é lead (painel do retarget). Para sair do custo de captação, o id vai também em campanhas_excluidas.';
