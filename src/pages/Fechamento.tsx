import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, CalendarCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { todaySP } from '@/lib/dates';
import { addDias, diaSemana } from '@/lib/conciliacao/datas';
import { diasSemFechamento } from '@/lib/conciliacao/fechamento';
import { useResumoDias } from '@/hooks/useFechamento';
import { UploadExtratos } from '@/components/fechamento/UploadExtratos';
import { ContagemCaixaCard } from '@/components/fechamento/ContagemCaixaCard';
import { InterApiCard, useInterApiInfo } from '@/components/fechamento/InterApiCard';
import { EmailImportCard } from '@/components/fechamento/EmailImportCard';
import { SaldoStoneCard } from '@/components/fechamento/SaldoStoneCard';
import { DiaDetalhe } from '@/components/fechamento/DiaDetalhe';
import { STATUS_DIA } from '@/components/fechamento/statusDia';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const br = (d: string) => d.split('-').reverse().slice(0, 2).join('/');

export default function Fechamento() {
  const hoje = todaySP();
  const [params, setParams] = useSearchParams();
  const mes = params.get('mes') || hoje.slice(0, 7);
  const dia = params.get('dia');
  const { data: dias = [], isLoading, error } = useResumoDias();
  const porDia = useMemo(() => new Map(dias.map(d => [d.data, d])), [dias]);
  const fechados = dias.filter(d => d.status === 'fechado').map(d => d.data);
  const primeiro = dias.map(d => d.data).sort()[0];
  const atraso = diasSemFechamento(fechados, hoje, primeiro);
  const { data: inter } = useInterApiInfo();
  const interApiOk = (d: string) => !!inter?.virada && d >= inter.virada && !!inter.ultimaOk && d <= new Date(inter.ultimaOk).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

  const set = (k: string, v: string | null) => setParams(p => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; });
  const mudarMes = (delta: number) => {
    const [y, m] = mes.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    set('mes', d.toISOString().slice(0, 7));
  };
  const inicioMes = `${mes}-01`;
  const celulas: (string | null)[] = Array(diaSemana(inicioMes)).fill(null);
  for (let d = inicioMes; d.startsWith(mes); d = addDias(d, 1)) celulas.push(d);
  const [y, m] = mes.split('-').map(Number);

  return <div className="space-y-4 p-4 md:p-6 max-w-6xl mx-auto pb-24">
    <div className="flex items-center gap-2"><CalendarCheck className="h-6 w-6 text-primary" /><h1 className="text-2xl font-bold">Fechamento do dia</h1></div>
    {atraso.qtd > 0 && <div role="status" className="flex items-center gap-2 rounded-lg border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm text-yellow-200">
      <AlertTriangle className="h-4 w-4 shrink-0" /> {atraso.qtd} {atraso.qtd === 1 ? 'dia' : 'dias'} sem fechamento desde {br(atraso.desde!)}
    </div>}
    <div className="grid gap-4 md:grid-cols-[1fr_320px]">
      <UploadExtratos />
      <ContagemCaixaCard hoje={porDia.get(hoje)} />
    </div>
    <SaldoStoneCard />
    <InterApiCard />
    <EmailImportCard />

    <div className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <Button variant="ghost" size="icon" aria-label="Mês anterior" onClick={() => mudarMes(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <h2 className="font-semibold">{MESES[m - 1]} {y}</h2>
        <Button variant="ghost" size="icon" aria-label="Próximo mês" onClick={() => mudarMes(1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
      {error ? <p className="text-sm text-red-400">Não foi possível carregar os dias.</p> : isLoading ? <Skeleton className="h-64" /> :
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(w => <div key={w} className="text-muted-foreground py-1">{w}</div>)}
          {celulas.map((d, i) => {
            if (!d) return <div key={`v${i}`} />;
            const r = porDia.get(d);
            const st = STATUS_DIA[r?.status ?? 'sem_extrato'];
            return <button key={d} type="button" onClick={() => set('dia', d)} aria-label={`Dia ${br(d)} ${st.label}`}
              className={`rounded border p-1 min-h-14 flex flex-col items-center justify-center ${st.cls} ${dia === d ? 'ring-2 ring-primary' : ''} ${d > hoje ? 'opacity-40' : ''}`}>
              <span className="text-sm font-semibold">{Number(d.slice(8))}</span>
              {r && r.pendencias_qtd > 0 && <span className="text-[10px]">{r.pendencias_qtd} pend.</span>}
              {r?.status === 'fechado' && <span className="text-[10px]">fechado</span>}
              {(!r || r.status === 'sem_extrato') && interApiOk(d) && <span className="text-[10px]">Inter via API</span>}
            </button>;
          })}
        </div>}
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {Object.values(STATUS_DIA).map(s => <span key={s.label} className={`rounded border px-2 py-0.5 ${s.cls}`}>{s.label}</span>)}
      </div>
    </div>

    {dia && <DiaDetalhe dia={dia} resumo={porDia.get(dia)} onClose={() => set('dia', null)} />}
  </div>;
}
