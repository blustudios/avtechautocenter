import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, CalendarCheck, Upload, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { todaySP } from '@/lib/dates';
import { addDias, diaSemana } from '@/lib/conciliacao/datas';
import { corDia, diasParaFechar, type CorDia } from '@/lib/conciliacao/fechamento';
import { useResumoDias, useMovimentoDias, useStatusFontes } from '@/hooks/useFechamento';
import { UploadExtratos } from '@/components/fechamento/UploadExtratos';
import { useInterApiInfo } from '@/components/fechamento/InterApiCard';
import { CartaoDia } from '@/components/fechamento/CartaoDia';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const br = (d: string) => d.split('-').reverse().slice(0, 2).join('/');
const dataSP = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const horaSP = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const COR: Record<CorDia, { label: string; cls: string }> = {
  fechado: { label: 'Fechado', cls: 'bg-green-500/15 text-green-300 border-green-500/40' },
  acao: { label: 'Precisa de ação', cls: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/40' },
  alterado: { label: 'Alterado após fechar', cls: 'bg-red-500/15 text-red-300 border-red-500/50' },
  sem_movimento: { label: 'Sem movimento', cls: 'bg-muted/40 text-muted-foreground/70 border-border/50' },
  futuro: { label: 'Futuro', cls: 'bg-transparent text-muted-foreground border-border' },
};

export default function Fechamento() {
  const hoje = todaySP();
  const [params, setParams] = useSearchParams();
  const mes = params.get('mes') || hoje.slice(0, 7);
  const diaSel = params.get('dia');
  const calAberto = params.get('cal') === '1';
  const enviar = params.get('enviar') === '1';
  const set = (k: string, v: string | null) => setParams(p => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; });

  const { data: dias = [], isLoading, error } = useResumoDias();
  const porDia = useMemo(() => new Map(dias.map(d => [d.data, d])), [dias]);
  const fechados = useMemo(() => new Set(dias.filter(d => d.status === 'fechado').map(d => d.data)), [dias]);
  const inicio = useMemo(() => {
    const base = [...fechados].sort()[0] ?? dias.map(d => d.data).sort()[0];
    const limite = addDias(hoje, -120);
    return base && base > limite ? base : base ? limite : undefined;
  }, [fechados, dias, hoje]);
  const inicioMes = `${mes}-01`;
  const fimMes = addDias(`${new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 1)).toISOString().slice(0, 10)}`, -1);
  const ini = inicio && inicio < inicioMes ? inicio : inicioMes;
  const fim = fimMes > hoje ? fimMes : hoje;
  const { data: movData, isLoading: movLoading } = useMovimentoDias(ini, fim);
  const mov = movData?.mov ?? new Map();
  const feriados = movData?.feriados ?? new Set<string>();
  const { data: inter } = useInterApiInfo();
  const { data: fontes } = useStatusFontes();
  const interOkAte = inter?.ultimaOk ? dataSP(inter.ultimaOk) : null;
  const interCobre = (d: string) => !!mov.get(d)?.tem_inter || (!!inter?.virada && d >= inter.virada && !!interOkAte && d <= interOkAte);

  const pendentes = movData ? diasParaFechar(inicio, hoje, fechados, feriados, mov) : [];
  const alterados = dias.filter(d => d.status === 'fechado' && d.pendencias_qtd > 0).sort((a, b) => a.data.localeCompare(b.data));
  const proximo = pendentes[0] ?? null;
  const dia = diaSel ?? proximo;

  const mudarMes = (delta: number) => {
    const [y, m] = mes.split('-').map(Number);
    set('mes', new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7));
  };
  const celulas: (string | null)[] = Array(diaSemana(inicioMes)).fill(null);
  for (let d = inicioMes; d.startsWith(mes); d = addDias(d, 1)) celulas.push(d);
  const [y, m] = mes.split('-').map(Number);
  const m0 = mov.get(dia ?? '');

  return <div className="space-y-4 p-4 md:p-6 max-w-3xl mx-auto pb-24">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="flex items-center gap-2"><CalendarCheck className="h-6 w-6 text-primary" /><h1 className="text-2xl font-bold">Fechamento</h1></div>
        <Link to="/configuracoes/integracoes" className="mt-1 block text-xs text-muted-foreground hover:text-primary">
          Inter: {interOkAte ? `API ok até ${br(interOkAte)}` : inter?.ultima?.status === 'erro' ? 'API com erro' : 'CSV'} · Stone: {fontes?.stoneUltimo ? `último relatório ${horaSP(fontes.stoneUltimo)}` : 'sem relatório'} · E-mail: {fontes?.emailAtivo ? 'ativo' : 'inativo'}
        </Link>
      </div>
      <Button variant="outline" size="sm" onClick={() => set('enviar', '1')}><Upload className="h-4 w-4 mr-1" />Enviar extrato</Button>
    </div>

    {alterados.length > 0 && <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-300">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>Dia fechado alterado depois do fechamento: {alterados.map((a, i) => <span key={a.data}>{i > 0 && ', '}<button type="button" className="underline font-medium" onClick={() => set('dia', a.data)}>{br(a.data)} ({a.pendencias_qtd} {a.pendencias_qtd === 1 ? 'item' : 'itens'})</button></span>)} — Revisar</span>
    </div>}

    {pendentes.length > 1 && <button type="button" onClick={() => set('dia', null)} className="flex w-full items-center gap-2 rounded-lg border border-yellow-500/40 bg-yellow-500/10 p-3 text-left text-sm text-yellow-200">
      <AlertTriangle className="h-4 w-4 shrink-0" /> {pendentes.length} dias para fechar
    </button>}

    {error ? <p className="text-sm text-red-400">Não foi possível carregar os dias.</p> : isLoading || movLoading ? <Skeleton className="h-80" /> :
      dia ? <>
        {diaSel && diaSel !== proximo && <div className="flex justify-between items-center text-sm">
          <span className="text-muted-foreground">Vendo um dia escolhido</span>
          {proximo && <Button size="sm" variant="ghost" onClick={() => set('dia', null)}>Ir para o próximo a fechar</Button>}
        </div>}
        {!diaSel && <p className="text-sm text-muted-foreground">Próximo dia a fechar</p>}
        <CartaoDia key={dia} dia={dia} resumo={porDia.get(dia)} interCobre={interCobre(dia)} pagamentoStone={!!m0?.tem_pagamento_stone} temStoneVendas={!!m0?.tem_stone_vendas}
          onEnviarExtrato={() => set('enviar', '1')} onFechado={() => set('dia', null)} />
      </> : <div className="rounded-xl border border-green-500/40 bg-green-500/10 p-6 text-center text-green-300">Tudo fechado até hoje.</div>}

    <div className="rounded-lg border border-border bg-card">
      <button type="button" className="flex w-full items-center justify-between p-4 font-semibold" onClick={() => set('cal', calAberto ? null : '1')} aria-expanded={calAberto}>
        {calAberto ? 'Esconder calendário' : 'Ver calendário'}<ChevronDown className={`h-4 w-4 transition-transform ${calAberto ? 'rotate-180' : ''}`} />
      </button>
      {calAberto && <div className="px-4 pb-4">
        <div className="mb-3 flex items-center justify-between">
          <Button variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => mudarMes(-1)}><ChevronLeft className="h-4 w-4" /></Button>
          <h2 className="font-semibold">{MESES[m - 1]} {y}</h2>
          <Button variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => mudarMes(1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(w => <div key={w} className="text-muted-foreground py-1">{w}</div>)}
          {celulas.map((d, i) => {
            if (!d) return <div key={`v${i}`} />;
            const r = porDia.get(d);
            const c = COR[corDia(d, hoje, r?.status, r?.pendencias_qtd ?? 0, feriados, mov.get(d))];
            return <button key={d} type="button" onClick={() => set('dia', d)} aria-label={`Dia ${br(d)} ${c.label}`}
              className={`rounded border p-1 min-h-12 flex flex-col items-center justify-center ${c.cls} ${dia === d ? 'ring-2 ring-primary' : ''}`}>
              <span className="text-sm font-semibold">{Number(d.slice(8))}</span>
              {r && r.pendencias_qtd > 0 && <span className="text-[10px]">{r.pendencias_qtd} pend.</span>}
            </button>;
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">{Object.values(COR).map(s => <span key={s.label} className={`rounded border px-2 py-0.5 ${s.cls}`}>{s.label}</span>)}</div>
      </div>}
    </div>

    <Dialog open={enviar} onOpenChange={o => set('enviar', o ? '1' : null)}>
      <DialogContent className="max-w-lg bg-popover border-border">
        <DialogHeader><DialogTitle>Enviar extrato</DialogTitle></DialogHeader>
        <UploadExtratos />
      </DialogContent>
    </Dialog>
  </div>;
}
