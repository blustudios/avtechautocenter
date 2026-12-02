import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { X, RefreshCw, Lock, Unlock, Link2, EyeOff, PlusCircle, Tag, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency } from '@/lib/format';
import { podeFecharDia } from '@/lib/conciliacao/fechamento';
import { reprocessar, vincularManual } from '@/lib/conciliacao/servico';
import { usePendenciasDia, ROTULO_ORIGEM, type Pendencia, type ResumoDia } from '@/hooks/useFechamento';
import { useFornecedores } from '@/hooks/useFornecedores';
import { LancamentoSaidaDialog } from '@/components/financeiro/LancamentoSaidaDialog';
import { VincularDialog, IgnorarDialog, SalvarApelidoDialog } from './PendenciaDialogs';
import { ParcelaPagaDialog, ParcelasLoteDialog, candidatosDe } from './ParcelaPagaDialog';
import { STATUS_DIA } from './statusDia';

const br = (d: string) => d.split('-').reverse().join('/');
const TIPO: Record<string, string> = {
  entrada_sem_vinculo: 'Entrada no extrato sem vínculo', saida_sem_vinculo: 'Saída no extrato sem vínculo',
  pagamento_sem_extrato: 'Pagamento sem linha no extrato', lancamento_sem_extrato: 'Lançamento sem linha no extrato', parcela_em_aberto: 'Saída com parcela/conta em aberto sugerida',
};
const QUASE: Record<string, string> = {
  cartoes: 'Cartões: soma não bateu', pix_maquininha_data_diferente: 'Pix maquininha com data diferente',
  pix_inter_data_diferente: 'Pix CNPJ com data diferente', lancamento_valor_diferente: 'Lançamento do fornecedor com valor diferente', parcela_em_aberto: 'Parcela em aberto encontrada',
  venda_stone_quase: 'Venda Stone com pagamento parecido (data ou tipo/parcelas diferente)', venda_stone_varias_os: 'Venda Stone pode corresponder a várias OS',
  pix_nome_diferente: 'Pix com nome de outro cliente', pix_varias_os: 'Pix pode corresponder a várias OS',
};

function Linha({ k, v, destaque }: { k: string; v: string; destaque?: 'ok' | 'erro' }) {
  return <div className="flex justify-between gap-2 text-sm"><span className="text-muted-foreground">{k}</span>
    <span className={`font-medium ${destaque === 'ok' ? 'text-green-400' : destaque === 'erro' ? 'text-red-400' : ''}`}>{v}</span></div>;
}

export function DiaDetalhe({ dia, resumo, onClose }: { dia: string; resumo?: ResumoDia; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: pendencias = [], isLoading, error } = usePendenciasDia(dia);
  const { data: fornecedores = [] } = useFornecedores();
  const [vinc, setVinc] = useState<Pendencia | null>(null);
  const [ign, setIgn] = useState<Pendencia | null>(null);
  const [apel, setApel] = useState<Pendencia | null>(null);
  const [lancar, setLancar] = useState<Pendencia | null>(null);
  const [parcela, setParcela] = useState<Pendencia | null>(null);
  const [lote, setLote] = useState(false);
  const [reabrir, setReabrir] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const status = resumo?.status ?? 'sem_extrato';
  const fechado = status === 'fechado';
  const n = (x: number | null | undefined) => Number(x ?? 0);
  const invalidar = () => { qc.invalidateQueries({ queryKey: ['fechamento'] }); qc.invalidateQueries({ queryKey: ['fin'] }); };

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); invalidar(); } catch (e: any) { toast.error(e?.message || 'Erro'); } finally { setBusy(false); } };
  const doReprocessar = () => run(async () => { const r = await reprocessar(dia, dia); toast.success(`Reprocessado: ${r.conciliadas} conciliadas, ${r.pendentes} pendentes`); });
  const fechar = () => run(async () => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from('fechamentos_dia').upsert({
      data: dia, status: 'fechado', fechado_em: new Date().toISOString(), fechado_por: u.user?.id ?? null,
      saldo_inter_extrato: resumo?.saldo_inter_extrato ?? null, saldo_stone_extrato: resumo?.saldo_stone_extrato ?? null, pendencias_qtd: 0,
    }, { onConflict: 'data' });
    if (error) throw error;
    toast.success(`Dia ${br(dia)} fechado`);
  });
  const doReabrir = () => run(async () => {
    const { error } = await supabase.from('fechamentos_dia').update({ status: 'pendente', reaberto_em: new Date().toISOString(), motivo_reabertura: motivo.trim() }).eq('data', dia);
    if (error) throw error;
    setReabrir(false); setMotivo(''); toast.success('Dia reaberto');
  });

  const fornLancar = lancar?.fornecedor_sugerido_id ? fornecedores.find(f => f.id === lancar.fornecedor_sugerido_id) : undefined;
  const initialLancar = lancar ? {
    id: '', tipo: 'saida', data: lancar.data, descricao: fornLancar?.nome ?? lancar.descricao,
    categoria_id: fornLancar?.categoria_padrao_id ?? null, origem_id: fornLancar?.origem_padrao_id ?? null,
    valor_previsto: Math.abs(Number(lancar.valor)), valor_realizado: Math.abs(Number(lancar.valor)), status_pagamento: 'pago',
    recorrencia_id: null, is_auto: false, mes_referencia: lancar.data.slice(0, 7) + '-01', fornecedor_id: fornLancar?.id ?? null,
  } as any : null;

  const { data: taxasDiv = [] } = useQuery({
    queryKey: ['fechamento', 'taxa-divergente', dia],
    queryFn: async () => {
      const { data, error } = await supabase.from('extrato_linhas').select('id, descricao, valor, pendencia_info').eq('data', dia).eq('origem', 'stone_vendas').not('pendencia_info->taxa_divergente', 'is', null);
      if (error) throw error;
      return (data || []) as any[];
    },
  });
  const vendasDia = n(resumo?.vendas_stone_qtd) > 0;
  const sugeridas = pendencias.filter(p => candidatosDe(p).length === 1);
  const cartaoDif = n(resumo?.cartoes_recebido) - n(resumo?.cartoes_esperado);
  return <section className="rounded-lg border border-border bg-card p-4 space-y-4" aria-label={`Dia ${br(dia)}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">{br(dia)}</h2>
        <span className={`rounded border px-2 py-0.5 text-xs ${STATUS_DIA[status].cls}`}>{STATUS_DIA[status].label}</span></div>
      <div className="flex flex-wrap gap-2">
        {!fechado && <Button variant="outline" size="sm" onClick={doReprocessar} disabled={busy}><RefreshCw className="h-4 w-4 mr-1" />Reprocessar</Button>}
        {fechado ? <Button variant="outline" size="sm" onClick={() => setReabrir(true)} disabled={busy}><Unlock className="h-4 w-4 mr-1" />Reabrir</Button>
          : <Button size="sm" onClick={fechar} disabled={busy || isLoading || !podeFecharDia(pendencias.length, status)} title={pendencias.length ? 'Resolva ou ignore todas as pendências' : undefined}><Lock className="h-4 w-4 mr-1" />Fechar dia</Button>}
        <Button variant="ghost" size="icon" aria-label="Fechar detalhes do dia" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
    </div>
    {resumo?.motivo_reabertura && !fechado && <p className="text-xs text-muted-foreground">Reaberto: {resumo.motivo_reabertura}</p>}

    <div className="grid gap-3 md:grid-cols-3">
      <div className="rounded border border-border p-3 space-y-1"><h3 className="text-sm font-semibold mb-1">Inter</h3>
        <Linha k="Entradas" v={formatCurrency(n(resumo?.entradas_inter))} />
        <Linha k="Saídas" v={formatCurrency(n(resumo?.saidas_inter))} />
        <Linha k="Saldo do extrato" v={resumo?.saldo_inter_extrato == null ? '—' : formatCurrency(n(resumo.saldo_inter_extrato))} />
      </div>
      <div className="rounded border border-border p-3 space-y-1"><h3 className="text-sm font-semibold mb-1">Stone</h3>
        {vendasDia ? <>
          <Linha k={`Vendas (${n(resumo?.vendas_stone_qtd)})`} v={formatCurrency(n(resumo?.vendas_stone_bruto))} />
          <Linha k="Líquido" v={formatCurrency(n(resumo?.vendas_stone_liquido))} />
          <Linha k="Taxas" v={formatCurrency(n(resumo?.vendas_stone_bruto) - n(resumo?.vendas_stone_liquido))} />
          {n(resumo?.taxa_divergente_qtd) > 0 && <Linha k="Taxa divergente" v={`${resumo!.taxa_divergente_qtd} venda(s)`} destaque="erro" />}
        </> : <>
        <Linha k="Pix maquininha" v={formatCurrency(n(resumo?.pix_stone))} />
        <Linha k="Cartões esperado" v={formatCurrency(n(resumo?.cartoes_esperado))} />
        <Linha k="Cartões recebido" v={formatCurrency(n(resumo?.cartoes_recebido))} destaque={Math.abs(cartaoDif) <= 0.05 ? 'ok' : 'erro'} />
        <Linha k="Saldo do extrato" v={resumo?.saldo_stone_extrato == null ? '—' : formatCurrency(n(resumo.saldo_stone_extrato))} />
        </>}
      </div>
      <div className="rounded border border-border p-3 space-y-1"><h3 className="text-sm font-semibold mb-1">Dinheiro</h3>
        <Linha k="Recebido em OS" v={formatCurrency(n(resumo?.dinheiro_os))} />
        <Linha k="Depósitos no caixa" v={formatCurrency(n(resumo?.depositos_caixa))} />
        <Linha k="Contagem" v={resumo?.contagem_dinheiro == null ? '—' : formatCurrency(n(resumo.contagem_dinheiro))} />
        {resumo?.diferenca_dinheiro != null && <Linha k="Diferença" v={formatCurrency(n(resumo.diferenca_dinheiro))} destaque={n(resumo.diferenca_dinheiro) === 0 ? 'ok' : 'erro'} />}
      </div>
    </div>

    {taxasDiv.length > 0 && <div role="status" className="rounded border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm text-yellow-200 space-y-1">
      <p className="font-medium">Taxa divergente (não impede o fechamento)</p>
      {taxasDiv.map(t => { const x = t.pendencia_info?.taxa_divergente ?? {}; return <p key={t.id} className="text-xs">{t.descricao} · {formatCurrency(Number(t.valor))}: taxa divergente (real {x.real_pct}% vs cadastrada {x.cadastrada_pct}%)</p>; })}
    </div>}

    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h3 className="font-semibold">Pendências {pendencias.length > 0 && `(${pendencias.length})`} {n(resumo?.ignoradas_qtd) > 0 && <span className="text-xs text-muted-foreground font-normal">· {resumo!.ignoradas_qtd} ignorada(s)</span>}</h3>
        {!fechado && sugeridas.length > 0 && <Button size="sm" onClick={() => setLote(true)}><CheckCircle2 className="h-4 w-4 mr-1" />Confirmar parcelas sugeridas ({sugeridas.length})</Button>}
      </div>
      {error ? <p className="text-sm text-red-400">Não foi possível carregar as pendências.</p> : isLoading ? <Skeleton className="h-24" /> :
        !pendencias.length ? <p className="text-sm text-muted-foreground">{status === 'sem_extrato' ? 'Nenhum extrato importado para este dia.' : 'Nenhuma pendência. O dia pode ser fechado.'}</p> :
          <ul className="space-y-2">
            {pendencias.map(p => {
              const extrato = p.ref_tipo === 'extrato_linha';
              const info = p.pendencia_info;
              return <li key={p.ref_tipo + p.ref_id} className="rounded border border-border p-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{TIPO[p.tipo_pendencia] ?? p.tipo_pendencia} · {ROTULO_ORIGEM[p.origem] ?? p.origem}</p>
                    <p className="text-sm break-words">{p.descricao}</p>
                    {p.fornecedor_sugerido && <p className="text-xs text-primary">Sugerido: {p.fornecedor_sugerido}</p>}
                    {p.regra_quase && <p className="text-xs text-yellow-300">{QUASE[p.regra_quase] ?? p.regra_quase}
                      {p.regra_quase === 'cartoes' && info && ` — esperado ${formatCurrency(info.esperado)}, recebido ${formatCurrency(info.recebido)}, diferença ${formatCurrency(info.diferenca)} (${info.pagamentos?.length ?? 0} pagamento(s))`}
                      {p.regra_quase === 'parcela_em_aberto' && ` — ${candidatosDe(p).length} candidato(s): ${candidatosDe(p)[0]?.descricao ?? ''}`}</p>}
                  </div>
                  <span className={`font-semibold shrink-0 ${Number(p.valor) < 0 ? 'text-red-400' : 'text-green-400'}`}>{formatCurrency(Number(p.valor))}</span>
                </div>
                {!fechado && <div className="mt-2 flex flex-wrap gap-2">
                  {extrato && candidatosDe(p).length > 0 && <Button size="sm" onClick={() => setParcela(p)}><CheckCircle2 className="h-4 w-4 mr-1" />Marcar parcela como paga</Button>}
                  {extrato && p.origem === 'inter' && Number(p.valor) < 0 && <Button size="sm" variant="outline" onClick={() => setLancar(p)}><PlusCircle className="h-4 w-4 mr-1" />Lançar</Button>}
                  <Button size="sm" variant="outline" onClick={() => setVinc(p)}><Link2 className="h-4 w-4 mr-1" />Vincular</Button>
                  <Button size="sm" variant="outline" onClick={() => setIgn(p)}><EyeOff className="h-4 w-4 mr-1" />Ignorar</Button>
                  {extrato && !p.fornecedor_sugerido_id && <Button size="sm" variant="ghost" onClick={() => setApel(p)}><Tag className="h-4 w-4 mr-1" />Salvar apelido</Button>}
                </div>}
              </li>;
            })}
          </ul>}
    </div>

    <VincularDialog p={vinc} onClose={() => setVinc(null)} />
    <ParcelaPagaDialog p={parcela} onClose={() => setParcela(null)} onDone={invalidar} />
    <ParcelasLoteDialog itens={sugeridas} open={lote} onClose={() => setLote(false)} onDone={invalidar} />
    <IgnorarDialog p={ign} onClose={() => setIgn(null)} />
    <SalvarApelidoDialog p={apel} texto={apel ? apel.descricao.replace(/^(Compra no débito|Pagamento de Título|Pix enviado|Pix recebido|Pagamento efetuado|Compra - crédito debitado)\s+/i, '') : ''} onClose={() => setApel(null)} />
    <LancamentoSaidaDialog open={!!lancar} onOpenChange={o => { if (!o) setLancar(null); }} initial={initialLancar}
      onSaved={async id => { const p = lancar; if (!p) return; try { await vincularManual(p.ref_id, 'lancamento', id, Math.abs(Number(p.valor))); toast.success('Lançamento vinculado ao extrato'); } catch (e: any) { toast.error(e?.message); } invalidar(); }} />
    <Dialog open={reabrir} onOpenChange={setReabrir}>
      <DialogContent className="max-w-sm bg-popover border-border">
        <DialogHeader><DialogTitle>Reabrir {br(dia)}</DialogTitle></DialogHeader>
        <div><Label htmlFor="motivo-reabrir">Motivo (obrigatório)</Label><Textarea id="motivo-reabrir" value={motivo} onChange={e => setMotivo(e.target.value)} className="bg-card" /></div>
        <DialogFooter><Button variant="outline" onClick={() => setReabrir(false)}>Cancelar</Button><Button onClick={doReabrir} disabled={!motivo.trim() || busy}>Reabrir</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
