import subprocess, concurrent.futures
URL=['psql','-h','/tmp/conciliacao-pg/socket','-p','55439','-U','nobody','-d','postgres','-v','ON_ERROR_STOP=1','-At']
def run(sql):return subprocess.run(URL+['-c',sql],capture_output=True,text=True)
fixture="""INSERT INTO fornecedores(id,nome) VALUES('33333333-3333-4333-8333-333333333333','Concorrência'); INSERT INTO servicos(id) VALUES('CONC-OS'); INSERT INTO servicos_custos(id,servico_id,valor,quantidade,data_compra,forma_pagamento,fornecedor_id,item) VALUES('22222222-2222-4222-8222-222222222222','CONC-OS',100,1,'2091-01-01','Débito','33333333-3333-4333-8333-333333333333','Teste'); INSERT INTO extrato_linhas(id,origem,data,descricao,valor,fornecedor_id) VALUES('44444444-4444-4444-8444-444444444444','inter','2091-01-01','A',-100,'33333333-3333-4333-8333-333333333333'),('55555555-5555-4555-8555-555555555555','inter','2091-01-01','B',-100,'33333333-3333-4333-8333-333333333333');"""
assert run(fixture).returncode==0
base="BEGIN; SET LOCAL ROLE authenticated; SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true); SELECT vincular_saidas(ARRAY['%s'::uuid], '[{\"ref_tipo\":\"servico_custo\",\"ref_id\":\"22222222-2222-4222-8222-222222222222\"}]'); COMMIT;"
try:
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(lambda id:run(base%id),['44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555']))
 assert sorted(r.returncode==0 for r in results)==[False,True], [r.stderr for r in results]
 check=run("SELECT count(*) FROM conciliacao_vinculos WHERE ref_id='22222222-2222-4222-8222-222222222222'; SELECT count(*) FROM extrato_linhas WHERE id IN('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555') AND status='conciliado';")
 assert check.stdout.strip().splitlines()==['1','1'],check.stdout
 print('PASS: duas transações concorrentes — um único vínculo, outra operação recusada sem alteração parcial')
finally:
 cleanup=run("DELETE FROM conciliacao_vinculos WHERE ref_id='22222222-2222-4222-8222-222222222222'; DELETE FROM extrato_linhas WHERE id IN('44444444-4444-4444-8444-444444444444','55555555-5555-4555-8555-555555555555'); DELETE FROM servicos_custos WHERE id='22222222-2222-4222-8222-222222222222'; DELETE FROM servicos WHERE id='CONC-OS'; DELETE FROM fornecedores WHERE id='33333333-3333-4333-8333-333333333333';")
 assert cleanup.returncode==0,cleanup.stderr
