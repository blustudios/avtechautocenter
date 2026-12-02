import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Upload, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
const fmtSit = (m: Record<string, number> | undefined, rot: string) => {
  const e = Object.entries(m ?? {}); if (!e.length) return '';
  return ` · ${e.reduce((a, [, n]) => a + n, 0)} linhas ${rot}: ${e.map(([k, n]) => `${k || '(vazio)'} (${n})`).join(', ')}`;
};
import { importarExtrato, reprocessar, type ResultadoImportacao } from '@/lib/conciliacao/servico';

export function UploadExtratos() {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resultados, setResultados] = useState<ResultadoImportacao[]>([]);

  const enviar = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    const ok: ResultadoImportacao[] = [];
    try {
      for (const f of files.slice(0, 2)) {
        try { ok.push(await importarExtrato(f)); }
        catch (e: any) { toast.error(`${f.name}: ${e?.message || 'falha ao importar'}`); }
      }
      if (ok.length) {
        const ini = ok.map(r => r.inicio).sort()[0], fim = ok.map(r => r.fim).sort().pop()!;
        const r = await reprocessar(ini, fim);
        toast.success(`Importado: ${ok.map(o => `${o.novas} linhas novas, ${o.existentes} já existiam (${o.origem === 'stone_vendas' ? 'vendas Stone' : o.origem})`).join(' · ')}. Conciliadas ${r.conciliadas}, pendentes ${r.pendentes}.`, { duration: 8000 });
      }
      setResultados(ok);
      qc.invalidateQueries({ queryKey: ['fechamento'] });
    } catch (e: any) {
      toast.error(e?.message || 'Erro ao conciliar');
    } finally { setBusy(false); if (input.current) input.current.value = ''; }
  };

  return <div>
    <button type="button" disabled={busy}
      onClick={() => input.current?.click()}
      onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); enviar(Array.from(e.dataTransfer.files)); }}
      className={`w-full rounded-lg border-2 border-dashed p-6 text-center transition-colors ${drag ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/60'}`}>
      {busy ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /> : <Upload className="mx-auto h-6 w-6 text-primary" />}
      <p className="mt-2 text-sm font-medium">{busy ? 'Importando e conciliando...' : 'Arraste os arquivos ou clique para escolher'}</p>
      <p className="text-xs text-muted-foreground">Inter: extrato (CSV) · Stone: relatório de vendas (CSV)</p>
      <p className="text-xs text-muted-foreground">Até 2 por vez · períodos repetidos não duplicam</p>
    </button>
    <input ref={input} type="file" accept=".csv,text/csv" multiple hidden aria-label="Arquivos de extrato" onChange={e => enviar(Array.from(e.target.files || []))} />
    {resultados.length > 0 && <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
      {resultados.map(r => <li key={r.nome}>{r.nome}: <span className="text-foreground">{r.novas} novas</span>, {r.existentes} já existiam{fmtSit(r.situacoesIgnoradas, 'ignoradas')}{fmtSit(r.situacoesDesconhecidas, 'com situação desconhecida (importadas)')}{r.atualizadas > 0 && `, ${r.atualizadas} vendas atualizadas`}{r.ignoradasApi > 0 && `, ${r.ignoradasApi} linhas ignoradas: período coberto pela API`}{r.ignoradasStoneCorte > 0 && (r.origem === 'stone' ? `, ${r.ignoradasStoneCorte} linhas do extrato Stone ignoradas — use o relatório de vendas` : `, ${r.ignoradasStoneCorte} vendas anteriores ao início ignoradas`)}</li>)}
    </ul>}
  </div>;
}
