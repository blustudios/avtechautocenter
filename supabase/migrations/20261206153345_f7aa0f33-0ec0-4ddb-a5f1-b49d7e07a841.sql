CREATE OR REPLACE VIEW public.vw_fechamento_movimento_dia WITH (security_invoker = true) AS
WITH m AS (
  SELECT data, true AS ext, origem = 'inter' AS inter, origem = 'stone_vendas' AS stone_vendas, false AS pag, false AS pag_stone, false AS lanc, false AS caixa
    FROM public.extrato_linhas
  UNION ALL
  SELECT p.data_pagamento, false, false, false, true,
         p.tipo IN ('Pix Máquina','Débito','Crédito à vista','Crédito Parcelado') AND (upper(coalesce(mq.nome,'')) = 'STONE' OR (mq.id IS NULL AND p.tipo = 'Pix Máquina')),
         false, false
    FROM public.servicos_pagamentos p LEFT JOIN public.maquininhas mq ON mq.id = p.maquininha_id
   WHERE p.pago AND p.data_pagamento IS NOT NULL
  UNION ALL
  SELECT data, false, false, false, false, false, true, false FROM public.financeiro_lancamentos WHERE status_pagamento = 'pago'
  UNION ALL
  SELECT data, false, false, false, false, false, false, true FROM public.financeiro_caixa_movimentos
)
SELECT data, bool_or(ext) AS tem_extrato, bool_or(inter) AS tem_inter, bool_or(stone_vendas) AS tem_stone_vendas,
       bool_or(pag) AS tem_pagamento, bool_or(pag_stone) AS tem_pagamento_stone, bool_or(lanc) AS tem_lancamento, bool_or(caixa) AS tem_caixa
  FROM m GROUP BY data;

GRANT SELECT ON public.vw_fechamento_movimento_dia TO authenticated;
GRANT SELECT ON public.vw_fechamento_movimento_dia TO service_role;