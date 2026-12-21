import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, AlertTriangle, X as XIcon, MoreHorizontal, Lock, ChevronDown, Upload } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { CurrencyInput } from '@/components/ui/currency-input';
import { formatCurrency } from '@/lib/format';
import { diaSemana } from '@/lib/conciliacao/datas';
import { confirmacaoFechar, diferencaDinheiro, passoDinheiro, passoExtratos, podeFecharCartao, type Passo } from '@/lib/conciliacao/fechamento';
import { reprocessar, vincularManual } from '@/lib/conciliacao/servico';
import { acaoPrincipal, temSugestao, tituloPendencia } from '@/lib/fechamento/pendencias';
import { usePendenciasDia, useDinheiroDia, type Pendencia, type ResumoDia } from '@/hooks/useFechamento';
import { useCategorias, useOrigens } from '@/hooks/financeiro/useFinanceiroData';
import { preencherSaidaExtrato } from '@/lib/fechamento/saida';
import { useFornecedores } from '@/hooks/useFornecedores';
import { LancamentoSaidaDialog } from '@/components/financeiro/LancamentoSaidaDialog';
import { DepositarDialog } from '@/components/financeiro/CaixaMovimentosDialogs';
import { VincularDialog, IgnorarDialog, SalvarApelidoDialog, type PreSelecao } from './PendenciaDialogs';
import { ParcelaPagaDialog, marcarParcelaPaga } from './ParcelaPagaDialog';
import { PendenciaItem, type AcaoPendencia } from './PendenciaItem';

const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const ddmm = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
export const tituloDia = (d: string) => `${SEMANA[diaSemana(d)]}, ${ddmm(d)}`;
const n = (x: number | null | undefined) => Number(x ?? 0);

function Icone({ s }: { s: Passo }) {
  if (s === 'ok') return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-green-500/20 text-green-400" aria-label="ok"><Check className="h-4 w-4" /></span>;
  if (s === 'aviso') return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-yellow-500/20 text-yellow-300" aria-label="atenção"><AlertTriangle className="h-3.5 w-3.5" /></span>;
  return <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-500/20 text-red-400" aria-label="falta"><XIcon className="h-4 w-4" /></span>;
}
function PassoBox({ num, titulo, s, children }: { num: number; titulo: string; s: Passo; children: React.ReactNode }) {
  return <div className="rounded-lg border border-border p-3 space-y-2">
    <div className="flex items-center gap-2"><Icone s={s} /><h3 className="font-semibold text-sm">{num}. {titulo}</h3></div>
    <div className="pl-8 space-y-2 text-sm">{children}</div>
  </div>;
}
function Linha({ k, v, erro }: { k: string; v: string; erro?: boolean }) {
  return <div className="flex justify-between gap-2 text-sm"><span className="text-muted-foreground">{k}</span><span className={`font-medium ${erro ? 'text-red-400' : ''}`}>{v}</span></div>;
}

interface Props {
  dia: string; resumo?: ResumoDia; interCobre: boolean; pagamentoStone: boolean; temStoneVendas: boolean;
  onEnviarExtrato: () => void; onFechado: () => void;
}

export function CartaoDia({ dia, resumo, interCobre, pagamentoStone, temStoneVendas, onEnviarExtrato, onFechado }: Props) {
  const qc = useQueryClient();
  const fechado = resumo?.status === 'fechado';
  const { data: pendencias = [], isLoading, error } = usePendenciasDia(dia);
  const { data: din } = useDinheiroDia(dia);
  const { data: fornecedores = [] } = useFornecedores();
  const [vinc, setVinc] = useState<{ p: Pendencia; pre: PreSelecao | null } | null>(null);
  const [ign, setIgn] = useState<Pendencia | null>(null);
  const [apel, setApel] = useState<Pendencia | null>(null);
  const { data: categorias = [] } = useCategorias();
  const { data: origens = [] } = useOrigens();
  const [insumo, setInsumo] = useState(false);
  const [lancar, setLancar] = useState<Pendencia | null>(null);
  const [parcela, setParcela] = useState<Pendencia | null>(null);
  const [lote, setLote] = useState(false);
  const [depositar, setDepositar] = useState(false);
  const [reabrir, setReabrir] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [motivoFechar, setMotivoFechar] = useState('');
  const [detalhes, setDetalhes] = useState(false);
  const [contado, setContado] = useState('0');
  const [busy, setBusy] = useState(false);
  const invalidar = () => { qc.invalidateQueries({ queryKey: ['fechamento'] }); qc.invalidateQueries({ queryKey: ['fin'] }); };
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); invalidar(); } catch (e: any) { toast.error(e?.message || 'Erro'); } finally { setBusy(false); } };

  // Reprocess once each time a not-closed day is opened.
  const reprocessado = useRef<string | null>(null);
  useEffect(() => {
    if (fechado || reprocessado.current === dia) return;
    reprocessado.current = dia;
    reprocessar(dia, dia).then(invalidar).catch(() => { /* silent: user can retry via menu */ });
  }, [dia, fechado]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setContado(resumo?.contagem_dinheiro != null ? String(resumo.contagem_dinheiro) : '0'); setDetalhes(false); }, [dia, resumo?.contagem_dinheiro]);

  const { data: taxasDiv = [] } = useQuery({
    queryKey: ['fechamento', 'taxa-divergente', dia],
    queryFn: async () => {
      const { data, error } = await supabase.from('extrato_linhas').select('id, descricao, valor, pendencia_info').eq('data', dia).eq('origem', 'stone_vendas').not('pendencia_info->taxa_divergente', 'is', null);
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  const ext = passoExtratos(interCobre, pagamentoStone, temStoneVendas);
  const osSemDep = (din?.os ?? []).filter(o => !o.depositado);
  const sistema = din?.saldoSistema ?? 0;
  const dif = resumo?.diferenca_dinheiro;
  const pDin = passoDinheiro(osSemDep.length, resumo?.contagem_dinheiro, dif);
  const pPend: Passo = pendencias.length ? 'erro' : 'ok';
  const pode = podeFecharCartao(ext.status, pendencias.length, osSemDep.length, fechado) && !isLoading && !error;
  const sugestoes = pendencias.filter(temSugestao);

  const salvarContagem = () => run(async () => {
    const v = parseFloat(contado) || 0;
    const { error } = await supabase.from('fechamentos_dia').upsert({
      data: dia, contagem_dinheiro: v, contagem_em: new Date().toISOString(), saldo_dinheiro_sistema: sistema, diferenca_dinheiro: diferencaDinheiro(v, sistema),
    }, { onConflict: 'data' });
    if (error) throw error;
    toast.success('Contagem registrada');
  });
  const gravarFechamento = (obs: string | null) => run(async () => {
    const { data: u } = await supabase.auth.getUser();
    const observacoes = [resumo?.observacoes, obs].filter(Boolean).join('\n') || null;
    const { error } = await supabase.from('fechamentos_dia').upsert({
      data: dia, status: 'fechado', fechado_em: new Date().toISOString(), fechado_por: u.user?.id ?? null,
      saldo_inter_extrato: resumo?.saldo_inter_extrato ?? null, saldo_stone_extrato: resumo?.saldo_stone_extrato ?? null, pendencias_qtd: 0, observacoes,
    }, { onConflict: 'data' });
    if (error) throw error;
    toast.success(`Dia ${ddmm(dia)} fechado`);
    setConfirmar(null); onFechado();
  });
  const clicarFechar = () => {
    const msg = confirmacaoFechar(resumo?.contagem_dinheiro, dif, formatCurrency);
    if (msg) { setMotivoFechar(''); setConfirmar(msg); } else gravarFechamento(null);
  };
  const doReabrir = () => run(async () => {
    const { error } = await supabase.from('fechamentos_dia').update({ status: 'pendente', reaberto_em: new Date().toISOString(), motivo_reabertura: motivo.trim() }).eq('data', dia);
    if (error) throw error;
    setReabrir(false); setMotivo(''); toast.success('Dia reaberto');
  });
  const doReprocessar = () => run(async () => { const r = await reprocessar(dia, dia); toast.success(`Reprocessado: ${r.conciliadas} conciliadas, ${r.pendentes} pendentes`); });

  const onAcao = (p: Pendencia, a: AcaoPendencia) => {
    setInsumo(a === 'insumo');
    if (a === 'insumo') return setLancar(p);
    if (a === 'principal') {
      const ap = acaoPrincipal(p);
      if (ap.tipo === 'parcela') return setParcela(p);
      if (ap.tipo === 'vincular_sugestao') return setVinc({ p, pre: ap.sugestao });
      if (ap.tipo === 'lancar') return setLancar(p);
      return setVinc({ p, pre: null });
    }
    if (a === 'vincular') setVinc({ p, pre: null });
    else if (a === 'lancar') setLancar(p);
    else if (a === 'ignorar') setIgn(p);
    else if (a === 'apelido') setApel(p);
    else if (a === 'parcela') setParcela(p);
  };
  const confirmarLote = () => run(async () => {
    let ok = 0; const erros: string[] = [];
    for (const p of sugestoes) {
      const ap = acaoPrincipal(p);
      try {
        if (ap.tipo === 'parcela') await marcarParcelaPaga(p.ref_id, ap.lancamento_id);
        else if (ap.tipo === 'vincular_sugestao') await vincularManual(p.ref_id, ap.sugestao.ref_tipo, ap.sugestao.ref_id, ap.sugestao.valor);
        ok++;
      } catch (e: any) { erros.push(`${tituloPendencia(p)}: ${e?.message}`); }
    }
    if (ok) toast.success(`${ok} sugestão(ões) confirmada(s)`);
    if (erros.length) toast.error(erros.join('\n'));
    setLote(false);
  });

  const movimentoLancar = useQuery({ queryKey: ['fechamento', 'movimento-lancar', lancar?.ref_id], enabled: !!lancar, queryFn: async () => { const { data, error } = await supabase.from('extrato_linhas').select('movimento').eq('id', lancar!.ref_id).single(); if (error) throw error; return data.movimento; } });
  const fornLancar = lancar?.fornecedor_sugerido_id ? fornecedores.find(f => f.id === lancar.fornecedor_sugerido_id) : undefined;
  const initialLancar = lancar ? preencherSaidaExtrato(lancar, fornLancar, categorias, origens, insumo, movimentoLancar.data) : null;
  const taxas = n(resumo?.vendas_stone_bruto) - n(resumo?.vendas_stone_liquido);

  return <section className="rounded-xl border border-border bg-card p-4 space-y-3" aria-label={`Dia ${ddmm(dia)}`}>
    <div className="flex items-center justify-between gap-2">
      <div>
        <h2 className="text-xl font-bold">{tituloDia(dia)}</h2>
        <p className="text-xs text-muted-foreground">{fechado ? 'Fechado — somente leitura' : 'Aberto'}{resumo?.motivo_reabertura && !fechado ? ` · Reaberto: ${resumo.motivo_reabertura}` : ''}</p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Opções do dia"><MoreHorizontal className="h-5 w-5" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {fechado ? <DropdownMenuItem onSelect={() => setReabrir(true)}>Reabrir dia</DropdownMenuItem>
            : <DropdownMenuItem onSelect={doReprocessar} disabled={busy}>Reprocessar (suporte)</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>

    {fechado && pendencias.length > 0 && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-300">
      <span>Este dia foi alterado depois do fechamento</span>
      <Button size="sm" variant="destructive" onClick={() => setReabrir(true)}>Reabrir para corrigir</Button>
    </div>}

    <PassoBox num={1} titulo="Extratos" s={ext.status}>
      {ext.status === 'ok' ? <p className="text-muted-foreground">Extratos do dia recebidos</p> : <>
        {ext.faltaInter && <p>Falta o extrato Inter de {ddmm(dia)}</p>}
        {ext.faltaStone && <p>Falta o relatório de vendas Stone de {ddmm(dia)}</p>}
        {!fechado && <Button size="sm" variant="outline" onClick={onEnviarExtrato}><Upload className="h-4 w-4 mr-1" />Enviar extrato</Button>}
      </>}
    </PassoBox>

    <PassoBox num={2} titulo="Dinheiro" s={pDin}>
      <p className="text-muted-foreground">Recebido em dinheiro nas OS <b className="text-foreground">{formatCurrency(n(resumo?.dinheiro_os))}</b> · Depositado no caixa <b className="text-foreground">{formatCurrency(n(resumo?.depositos_caixa))}</b></p>
      {osSemDep.length > 0 && <div className="space-y-1">
        <p className="text-red-300">OS em dinheiro sem depósito:</p>
        <ul className="space-y-1">{osSemDep.map(o => <li key={o.id} className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1">
          <span className="truncate">OS {o.servico_id}{o.cliente ? ` · ${o.cliente}` : ''}</span><span className="shrink-0 font-medium">{formatCurrency(o.valor)}</span>
        </li>)}</ul>
        {!fechado && <Button size="sm" onClick={() => setDepositar(true)}>Depositar</Button>}
      </div>}
      <div className="rounded border border-border p-2 space-y-2">
        <Linha k={`Saldo no sistema até ${ddmm(dia)}`} v={formatCurrency(sistema)} />
        {fechado ? <>
          <Linha k="Valor contado" v={resumo?.contagem_dinheiro == null ? '—' : formatCurrency(n(resumo.contagem_dinheiro))} />
          {dif != null && <Linha k="Diferença" v={formatCurrency(n(dif))} erro={n(dif) !== 0} />}
        </> : <>
          <div><Label htmlFor="valor-contado" className="text-xs text-muted-foreground">Valor contado</Label>
            <div className="flex gap-2"><CurrencyInput value={contado} onChange={setContado} className="bg-background h-11 text-lg" />
              <Button className="h-11" variant="outline" onClick={salvarContagem} disabled={busy}>Salvar</Button></div></div>
          <p className={`text-sm ${diferencaDinheiro(parseFloat(contado) || 0, sistema) === 0 ? 'text-green-400' : 'text-yellow-300'}`}>Diferença: {formatCurrency(diferencaDinheiro(parseFloat(contado) || 0, sistema))}</p>
          {resumo?.contagem_dinheiro == null ? <p className="text-xs text-yellow-300">Contagem ainda não registrada (não impede o fechamento).</p>
            : n(dif) !== 0 && <p className="text-xs text-yellow-300">Contagem registrada com diferença de {formatCurrency(n(dif))}.</p>}
        </>}
      </div>
    </PassoBox>

    <PassoBox num={3} titulo="Pendências" s={pPend}>
      {error ? <p className="text-red-400">Não foi possível carregar as pendências.</p> : isLoading ? <Skeleton className="h-16" /> :
        !pendencias.length ? <p className="text-muted-foreground">Nenhuma pendência{n(resumo?.ignoradas_qtd) > 0 ? ` · ${resumo!.ignoradas_qtd} ignorada(s)` : ''}</p> : <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>{pendencias.length} {pendencias.length === 1 ? 'item' : 'itens'} para resolver</p>
            {!fechado && sugestoes.length >= 2 && <Button size="sm" variant="outline" onClick={() => setLote(true)}>Confirmar todas as sugestões ({sugestoes.length})</Button>}
          </div>
          <ul className="space-y-2 -ml-8">{pendencias.map(p => <PendenciaItem key={p.ref_tipo + p.ref_id} p={p} somenteLeitura={fechado} onAcao={a => onAcao(p, a)} />)}</ul>
        </>}
    </PassoBox>

    <div className="rounded-lg border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground">
          Entradas <b className="text-foreground">{formatCurrency(n(resumo?.entradas_inter))}</b> · Saídas <b className="text-foreground">{formatCurrency(n(resumo?.saidas_inter))}</b> · Vendas Stone <b className="text-foreground">{formatCurrency(n(resumo?.vendas_stone_bruto))}</b> (taxas {formatCurrency(taxas)}){taxasDiv.length > 0 && <AlertTriangle className="inline h-4 w-4 ml-1 text-yellow-300" aria-label="Taxa divergente" />} · Dinheiro <b className="text-foreground">{formatCurrency(n(resumo?.dinheiro_os))}</b>
        </p>
        <Button size="sm" variant="ghost" onClick={() => setDetalhes(v => !v)} aria-expanded={detalhes}>Ver detalhes<ChevronDown className={`h-4 w-4 ml-1 transition-transform ${detalhes ? 'rotate-180' : ''}`} /></Button>
      </div>
      {detalhes && <div className="mt-3 space-y-3">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded border border-border p-3 space-y-1"><h4 className="font-semibold mb-1">Inter</h4>
            <Linha k="Entradas" v={formatCurrency(n(resumo?.entradas_inter))} /><Linha k="Saídas" v={formatCurrency(n(resumo?.saidas_inter))} />
            <Linha k="Saldo do extrato" v={resumo?.saldo_inter_extrato == null ? '—' : formatCurrency(n(resumo.saldo_inter_extrato))} /></div>
          <div className="rounded border border-border p-3 space-y-1"><h4 className="font-semibold mb-1">Stone</h4>
            {n(resumo?.vendas_stone_qtd) > 0 ? <>
              <Linha k={`Vendas (${n(resumo?.vendas_stone_qtd)})`} v={formatCurrency(n(resumo?.vendas_stone_bruto))} />
              <Linha k="Líquido" v={formatCurrency(n(resumo?.vendas_stone_liquido))} /><Linha k="Taxas" v={formatCurrency(taxas)} />
            </> : <>
              <Linha k="Pix maquininha" v={formatCurrency(n(resumo?.pix_stone))} />
              <Linha k="Cartões esperado" v={formatCurrency(n(resumo?.cartoes_esperado))} />
              <Linha k="Cartões recebido" v={formatCurrency(n(resumo?.cartoes_recebido))} erro={Math.abs(n(resumo?.cartoes_recebido) - n(resumo?.cartoes_esperado)) > 0.05} />
            </>}</div>
          <div className="rounded border border-border p-3 space-y-1"><h4 className="font-semibold mb-1">Dinheiro</h4>
            <Linha k="Recebido em OS" v={formatCurrency(n(resumo?.dinheiro_os))} /><Linha k="Depósitos no caixa" v={formatCurrency(n(resumo?.depositos_caixa))} />
            <Linha k="Saques do caixa" v={formatCurrency(n(resumo?.saques_caixa))} /></div>
        </div>
        {taxasDiv.length > 0 && <div className="rounded border border-yellow-500/40 bg-yellow-500/10 p-3 text-yellow-200 space-y-1">
          <p className="font-medium">Taxa divergente (não impede o fechamento)</p>
          {taxasDiv.map(t => { const x = t.pendencia_info?.taxa_divergente ?? {}; return <p key={t.id} className="text-xs">{t.descricao} · {formatCurrency(Number(t.valor))}: real {x.real_pct}% vs cadastrada {x.cadastrada_pct}%</p>; })}
        </div>}
        {resumo?.observacoes && <p className="text-xs text-muted-foreground whitespace-pre-line">Observações: {resumo.observacoes}</p>}
      </div>}
    </div>

    {!fechado && <Button className="w-full h-12 text-base" onClick={clicarFechar} disabled={!pode || busy}><Lock className="h-4 w-4 mr-2" />Fechar {ddmm(dia)}</Button>}

    {vinc && <VincularDialog p={vinc.p} pre={vinc.pre} onClose={() => setVinc(null)} />}
    <ParcelaPagaDialog p={parcela} onClose={() => setParcela(null)} onDone={invalidar} />
    <IgnorarDialog p={ign} onClose={() => setIgn(null)} />
    <SalvarApelidoDialog p={apel} texto={apel ? apel.descricao.replace(/^(Compra no débito|Pagamento de Título|Pix enviado|Pix recebido|Pagamento efetuado|Compra - crédito debitado)\s+/i, '') : ''} onClose={() => setApel(null)} />
    <LancamentoSaidaDialog open={!!lancar} onOpenChange={o => { if (!o) setLancar(null); }} initial={initialLancar}
      onSaved={async id => { const p = lancar; if (!p) return; try { await vincularManual(p.ref_id, 'lancamento', id, Math.abs(Number(p.valor))); toast.success('Lançamento vinculado ao extrato'); } catch (e: any) { toast.error(e?.message); } invalidar(); }} />
    <DepositarDialog open={depositar} onOpenChange={o => { setDepositar(o); if (!o) invalidar(); }} mesRef={`${dia.slice(0, 7)}-01`} dia={dia} />
    <Dialog open={lote} onOpenChange={setLote}>
      <DialogContent className="max-w-md bg-popover border-border">
        <DialogHeader><DialogTitle>Confirmar sugestões ({sugestoes.length})</DialogTitle></DialogHeader>
        <ul className="space-y-2 max-h-80 overflow-auto text-sm">{sugestoes.map(p => <li key={p.ref_id} className="rounded border border-border p-2">{tituloPendencia(p)}<p className="text-xs text-primary">{acaoPrincipal(p).rotulo}</p></li>)}</ul>
        <DialogFooter><Button variant="outline" onClick={() => setLote(false)}>Cancelar</Button><Button onClick={confirmarLote} disabled={busy}>Confirmar todas</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={!!confirmar} onOpenChange={o => !o && setConfirmar(null)}>
      <DialogContent className="max-w-sm bg-popover border-border">
        <DialogHeader><DialogTitle>{confirmar}</DialogTitle></DialogHeader>
        <div><Label htmlFor="motivo-fechar">Motivo (obrigatório)</Label><Textarea id="motivo-fechar" value={motivoFechar} onChange={e => setMotivoFechar(e.target.value)} className="bg-card" /></div>
        <DialogFooter><Button variant="outline" onClick={() => setConfirmar(null)}>Cancelar</Button>
          <Button onClick={() => gravarFechamento(`${confirmar?.replace(/\?$/, '')}: ${motivoFechar.trim()}`)} disabled={!motivoFechar.trim() || busy}>Fechar dia</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={reabrir} onOpenChange={setReabrir}>
      <DialogContent className="max-w-sm bg-popover border-border">
        <DialogHeader><DialogTitle>Reabrir {ddmm(dia)}</DialogTitle></DialogHeader>
        <div><Label htmlFor="motivo-reabrir">Motivo (obrigatório)</Label><Textarea id="motivo-reabrir" value={motivo} onChange={e => setMotivo(e.target.value)} className="bg-card" /></div>
        <DialogFooter><Button variant="outline" onClick={() => setReabrir(false)}>Cancelar</Button><Button onClick={doReabrir} disabled={!motivo.trim() || busy}>Reabrir</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
