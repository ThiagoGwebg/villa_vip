-- ============================================================================
--  003 — Pedidos do site deixam de expirar
--  Remove a rotina diária que apagava pedidos com mais de 30 dias e a
--  permissão de DELETE que a faxina do app usava. Não altera nem apaga pedidos.
--  Pode ser executada mais de uma vez. Rode no SQL Editor do Supabase.
-- ============================================================================

do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid)
       from cron.job
      where jobname = 'purge-pedidos-30d';
  end if;
end
$$;

drop policy if exists "pedidos: dono apaga" on public.pedidos;
