-- Run only against an isolated test database. Every fixture is rolled back.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
DO $$
DECLARE a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); f uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid; r jsonb; datas date[]; antes bigint; d uuid;
BEGIN
 INSERT INTO fornecedores(id,nome) VALUES(f,'Fornecedor teste');
 INSERT INTO servicos(id,valor_liquido,custo_total,lucro_liquido) VALUES('TEST-OS',1000,275.6,724.4);
 INSERT INTO servicos_custos(id,servico_id,valor,quantidade,data_compra,forma_pagamento,fornecedor_id,item) VALUES(c,'TEST-OS',137.8,2,'2090-12-07','Débito',f,'Pastilhas');
 INSERT INTO extrato_linhas(id,origem,data,descricao,valor,fornecedor_id) VALUES(a,'inter','2090-12-07','Teste A',-206.99,f),(b,'inter','2090-12-07','Teste B',-68.61,f);
 g:=vincular_saidas(ARRAY[a,b],jsonb_build_array(jsonb_build_object('ref_tipo','servico_custo','ref_id',c)),'vincular');
 IF (SELECT count(*) FROM conciliacao_vinculos WHERE grupo=g)<>2 OR (SELECT count(*) FROM extrato_linhas WHERE id IN(a,b) AND status='conciliado')<>2 THEN RAISE EXCEPTION 'Falhou N linhas x custo'; END IF;
 SELECT listar_extratos('inter','2090-12-01','2090-12-31') INTO r;
 IF (r->>'total')::integer<>2 OR jsonb_array_length(r->'linhas'->0->'vinculados')<>1 THEN RAISE EXCEPTION 'Falhou consulta de vínculos'; END IF;
 INSERT INTO fechamentos_dia(data,status) VALUES('2090-12-07','fechado');
 BEGIN PERFORM reverter_extrato(a,'desvincular'); RAISE EXCEPTION 'TEST_FAIL: permitiu dia fechado'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST_FAIL%' THEN RAISE; END IF; END;
 IF (SELECT count(*) FROM conciliacao_vinculos WHERE grupo=g)<>2 THEN RAISE EXCEPTION 'Alterou grupo fechado'; END IF;
 UPDATE fechamentos_dia SET status='pendente' WHERE data='2090-12-07';
 SELECT array_agg(x) INTO datas FROM reverter_extrato(b,'desvincular') x;
 IF datas<>ARRAY['2090-12-07'::date] OR EXISTS(SELECT 1 FROM conciliacao_vinculos WHERE grupo=g) THEN RAISE EXCEPTION 'Falhou reversão integral'; END IF;
 -- Partial matching: one outflow, two costs and a store supply difference.
 UPDATE extrato_linhas SET valor=-398 WHERE id=a;
 UPDATE servicos_custos SET valor=50,quantidade=2,data_compra='2090-12-07' WHERE id=c;
 INSERT INTO servicos_custos(servico_id,valor,quantidade,data_compra,forma_pagamento,fornecedor_id,item) VALUES('TEST-OS',48,1,'2090-12-07','PIX',f,'Segundo custo') RETURNING id INTO d;
 g:=vincular_saidas(ARRAY[a],jsonb_build_array(jsonb_build_object('ref_tipo','servico_custo','ref_id',c),jsonb_build_object('ref_tipo','servico_custo','ref_id',d)),'insumo');
 IF (SELECT count(*) FROM conciliacao_vinculos WHERE grupo=g)<>3 OR (SELECT sum(valor_realizado) FROM financeiro_lancamentos WHERE fornecedor_id=f)<>250 THEN RAISE EXCEPTION 'Falhou insumo parcial'; END IF;
 -- A used reference must roll back the whole operation.
 antes:=(SELECT count(*) FROM conciliacao_vinculos);
 BEGIN PERFORM vincular_saidas(ARRAY[b],jsonb_build_array(jsonb_build_object('ref_tipo','servico_custo','ref_id',c)),'vincular'); RAISE EXCEPTION 'TEST_FAIL: permitiu reutilização'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST_FAIL%' THEN RAISE; END IF; END;
 IF antes<>(SELECT count(*) FROM conciliacao_vinculos) OR (SELECT status FROM extrato_linhas WHERE id=b)<>'pendente' THEN RAISE EXCEPTION 'Falhou rollback'; END IF;
 PERFORM reverter_extrato(a,'desvincular');
 -- Unit price adjustment must honor quantity and recalculate profit/history.
 UPDATE extrato_linhas SET valor=-447.03 WHERE id=a;
 UPDATE servicos_custos SET valor=226.015,quantidade=2 WHERE id=c;
 g:=vincular_saidas(ARRAY[a],jsonb_build_array(jsonb_build_object('ref_tipo','servico_custo','ref_id',c)),'ajustar');
 IF (SELECT round(valor*quantidade,2) FROM servicos_custos WHERE id=c)<>447.03 THEN RAISE EXCEPTION 'Falhou ajuste unitário'; END IF;
 IF (SELECT custo_total FROM servicos WHERE id='TEST-OS')<>495.03 OR (SELECT lucro_liquido FROM servicos WHERE id='TEST-OS')<>504.97 OR (SELECT count(*) FROM servicos_historico WHERE servico_id='TEST-OS')<>3 THEN RAISE EXCEPTION 'Falhou cálculo/histórico'; END IF;
 PERFORM reverter_extrato(a,'desvincular');
 PERFORM ignorar_linha_extrato(b,'Insumo teste');
 IF (SELECT status FROM extrato_linhas WHERE id=b)<>'ignorado' THEN RAISE EXCEPTION 'Falhou ignorar'; END IF;
 PERFORM reverter_extrato(b,'reverter');
 IF (SELECT motivo_ignorado FROM extrato_linhas WHERE id=b) IS NOT NULL THEN RAISE EXCEPTION 'Falhou limpar motivo'; END IF;
 BEGIN PERFORM ignorar_linha_extrato(b,''); RAISE EXCEPTION 'TEST_FAIL: permitiu motivo vazio'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST_FAIL%' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: N↔1, consulta, grupo fechado, reversão, insumo parcial, não reutilização, rollback, quantidade, lucro, histórico e motivo';
END $$;
-- Non-staff caller cannot mutate or read private rows.
SELECT set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999999',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM extrato_linhas) THEN RAISE EXCEPTION 'Falhou RLS'; END IF;
 BEGIN PERFORM vincular_saidas(ARRAY[gen_random_uuid()],'[]'::jsonb); RAISE EXCEPTION 'TEST_FAIL: permitiu não staff'; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'TEST_FAIL%' THEN RAISE; END IF; END;
 RAISE NOTICE 'PASS: RLS e acesso da equipe';
END $$;
ROLLBACK;
