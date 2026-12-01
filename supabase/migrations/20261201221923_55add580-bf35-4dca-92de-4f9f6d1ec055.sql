ALTER TABLE public.servicos_custos ADD COLUMN IF NOT EXISTS forma_pagamento text NOT NULL DEFAULT 'Débito';
ALTER TABLE public.financeiro_caixa_movimentos ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'manual';
UPDATE public.financeiro_caixa_movimentos SET origem = 'servico_pagamento' WHERE servico_pagamento_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS financeiro_caixa_movimentos_servico_origem_idx ON public.financeiro_caixa_movimentos (servico_id, origem);
INSERT INTO public.configuracoes_app (chave, valor) VALUES ('formas_pagamento_custo', '["Débito","Dinheiro","PIX"]'::jsonb) ON CONFLICT (chave) DO NOTHING;