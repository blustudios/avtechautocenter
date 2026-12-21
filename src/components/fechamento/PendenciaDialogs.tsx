import { useEffect, useState } from 'react';
import { VincularSaidaDialog } from './VincularSaidaDialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { CurrencyInput } from '@/components/ui/currency-input';
import { FavorecidoCombobox } from '@/components/fornecedores/FavorecidoCombobox';
import { buscarFornecedores, type FornecedorCadastro } from '@/hooks/useFornecedores';
import { encontrarConflitoApelido } from '@/lib/fornecedores/match';
import { formatCurrency } from '@/lib/format';
import { addDias } from '@/lib/conciliacao/datas';
import { vincularManual, vincularManualVarios, valorCusto } from '@/lib/conciliacao/servico';
import { nomesBatem, nomePagador, type LinhaC } from '@/lib/conciliacao/regras';
import { diffDias } from '@/lib/conciliacao/datas';
import { Checkbox } from '@/components/ui/checkbox';
import type { Pendencia } from '@/hooks/useFechamento';

const br = (d: string | null) => d ? d.split('-').reverse().join('/') : '—';
interface Candidato { ref_tipo: string; ref_id: string; data: string | null; descricao: string; valor: number; }
const ROTULO: Record<string, string> = { servico_pagamento: 'Pagamento', lancamento: 'Lançamento', servico_custo: 'Custo', extrato_linha: 'Extrato' };

function useInvalidar() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ['fechamento'] }); qc.invalidateQueries({ queryKey: ['fin'] }); };
}

export interface PreSelecao { ref_tipo: string; ref_id: string; valor: number; rotulo: string }
/** `pre` opens the dialog with a suggested candidate already selected. */
export function VincularDialog({ p, onClose, pre }: { p: Pendencia | null; onClose: () => void; pre?: PreSelecao | null }) {
  if (p && p.ref_tipo === 'extrato_linha' && Number(p.valor) < 0) return <VincularSaidaDialog key={p.ref_id} p={p} onClose={onClose} pre={pre} />;
  if (p && p.ref_tipo === 'extrato_linha' && Number(p.valor) > 0 && (!pre || pre.ref_tipo === 'servico_pagamento')) return <VincularEntradaDialog p={p} onClose={onClose} pre={pre} />;
  return <VincularSimplesDialog p={p} onClose={onClose} pre={pre} />;
}

interface PagCand { id: string; tipo: string; valor: number; data: string; servico_id: string; cliente: string | null; bate: boolean; }

/** Incoming line ↔ one or more unlinked service payments; enabled only when the selected sum is within R$ 0,05. */
function VincularEntradaDialog({ p, onClose, pre }: { p: Pendencia; onClose: () => void; pre?: PreSelecao | null }) {
  const invalidar = useInvalidar();
  const [todosTipos, setTodosTipos] = useState(!!pre);
  const [busca, setBusca] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set(pre ? [pre.ref_id] : []));
  const [saving, setSaving] = useState(false);
  const alvo = Number(p.valor);
  const { data, isLoading } = useQuery({
    queryKey: ['fechamento', 'candidatos-entrada', p.ref_id, todosTipos],
    queryFn: async () => {
      const { data: linha, error: e1 } = await supabase.from('extrato_linhas').select('id, origem, data, movimento, descricao, contraparte, valor, fornecedor_id').eq('id', p.ref_id).single();
      if (e1) throw e1;
      const pagador = nomePagador(linha as LinhaC);
      const tipos = todosTipos ? ['Pix CNPJ', 'Pix Máquina', 'Dinheiro', 'Débito', 'Crédito à vista', 'Crédito Parcelado']
        : linha.origem === 'stone_vendas' ? ['Pix Máquina', 'Débito', 'Crédito à vista', 'Crédito Parcelado'] : [linha.origem === 'stone' ? 'Pix Máquina' : 'Pix CNPJ'];
      const { data: pg, error } = await supabase.from('servicos_pagamentos').select('id, tipo, valor, data_pagamento, servico_id, servicos(clientes(nome))')
        .eq('pago', true).in('tipo', tipos).gte('data_pagamento', addDias(linha.data, -30)).lte('data_pagamento', addDias(linha.data, 3)).limit(500);
      if (error) throw error;
      const ids = (pg || []).map((x: any) => x.id);
      const ja = new Set<string>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data: v } = await supabase.from('conciliacao_vinculos').select('ref_id').eq('ref_tipo', 'servico_pagamento').in('ref_id', ids.slice(i, i + 100));
        (v || []).forEach(x => ja.add(x.ref_id));
      }
      const lista: PagCand[] = (pg || []).filter((x: any) => !ja.has(x.id)).map((x: any) => {
        const cliente = x.servicos?.clientes?.nome ?? null;
        return { id: x.id, tipo: x.tipo, valor: Number(x.valor), data: x.data_pagamento, servico_id: x.servico_id, cliente, bate: nomesBatem(cliente, pagador) };
      }).sort((a, b) => Number(b.bate) - Number(a.bate) || Math.abs(diffDias(a.data, linha.data)) - Math.abs(diffDias(b.data, linha.data)));
      return { pagador, lista };
    },
  });
  const lista = (data?.lista ?? []).filter(c => { const q = busca.trim().toLowerCase(); return !q || c.servico_id.toLowerCase().includes(q) || (c.cliente ?? '').toLowerCase().includes(q); });
  const escolhidos = (data?.lista ?? []).filter(c => sel.has(c.id));
  const soma = Math.round(escolhidos.reduce((s, c) => s + c.valor, 0) * 100) / 100;
  const dif = Math.round((alvo - soma) * 100) / 100;
  const pode = escolhidos.length > 0 && Math.abs(dif) <= 0.05 + 1e-9;
  const toggle = (id: string) => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const salvar = async () => {
    setSaving(true);
    try {
      await vincularManualVarios(p.ref_id, escolhidos.map(c => ({ ref_tipo: 'servico_pagamento', ref_id: c.id, valor: c.valor })));
      toast.success('Vinculado'); invalidar(); onClose();
    } catch (e: any) { toast.error(e?.message || 'Erro ao vincular'); } finally { setSaving(false); }
  };
  return <Dialog open onOpenChange={o => !o && onClose()}>
    <DialogContent className="max-w-lg bg-popover border-border">
      <DialogHeader><DialogTitle>Vincular a pagamentos de OS</DialogTitle></DialogHeader>
      <p className="text-sm text-muted-foreground">{br(p.data)} · {data?.pagador || p.descricao} · {formatCurrency(alvo)}</p>
      <Input placeholder="Buscar por OS ou cliente" value={busca} onChange={e => setBusca(e.target.value)} className="bg-card" />
      <label className="flex items-center gap-2 text-sm"><Checkbox checked={todosTipos} onCheckedChange={v => { setTodosTipos(!!v); setSel(new Set()); }} />Mostrar todos os tipos</label>
      <div className="max-h-72 overflow-y-auto space-y-1" aria-label="Pagamentos">
        {isLoading ? <p className="text-sm text-muted-foreground">Buscando...</p> : !lista.length ? <p className="text-sm text-muted-foreground">Nenhum pagamento sem vínculo encontrado.</p> :
          lista.map(c => <label key={c.id} className={`flex items-center gap-2 rounded border p-2 text-sm cursor-pointer ${sel.has(c.id) ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/40'}`}>
            <Checkbox checked={sel.has(c.id)} onCheckedChange={() => toggle(c.id)} />
            <span className="flex-1 min-w-0">
              <span className="block text-xs text-muted-foreground">OS {c.servico_id} · {c.tipo} · {br(c.data)}</span>
              <span className={`block truncate ${c.bate ? 'text-primary' : ''}`}>{c.cliente ?? 'Sem cliente'}</span>
            </span>
            <span className="font-medium shrink-0">{formatCurrency(c.valor)}</span>
          </label>)}
      </div>
      <div className="flex justify-between text-sm"><span>Selecionado: <b>{formatCurrency(soma)}</b></span>
        <span className={Math.abs(dif) <= 0.05 ? 'text-green-500' : 'text-destructive'}>Diferença: {formatCurrency(dif)}</span></div>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={!pode || saving}>Vincular ({escolhidos.length})</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

function VincularSimplesDialog({ p, onClose, pre }: { p: Pendencia | null; onClose: () => void; pre?: PreSelecao | null }) {
  const invalidar = useInvalidar();
  const [valor, setValor] = useState('0');
  const [janela, setJanela] = useState(7);
  const [sel, setSel] = useState<Candidato | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (p) { setValor(String(Math.abs(Number(p.valor)))); setJanela(7); setSel(pre ? { ref_tipo: pre.ref_tipo, ref_id: pre.ref_id, data: null, descricao: `Sugestão: ${pre.rotulo}`, valor: pre.valor } : null); }
  }, [p, pre]);
  const v = parseFloat(valor) || 0;
  const doExtrato = p?.ref_tipo === 'extrato_linha';
  const { data: cands = [], isLoading } = useQuery({
    queryKey: ['fechamento', 'candidatos', p?.ref_tipo, p?.ref_id, v, janela],
    enabled: !!p,
    queryFn: async (): Promise<Candidato[]> => {
      const ini = addDias(p!.data, -janela), fim = addDias(p!.data, janela);
      const faixa = <T,>(q: T & { gte: any; lte: any }, col: string) => v > 0 ? (q as any).gte(col, v - 0.005).lte(col, v + 0.005) : q;
      let out: Candidato[] = [];
      if (doExtrato) {
        const [pg, lc, cu] = await Promise.all([
          faixa(supabase.from('servicos_pagamentos').select('id, tipo, valor, data_pagamento, servico_id').eq('pago', true).gte('data_pagamento', ini).lte('data_pagamento', fim) as any, 'valor').limit(50),
          faixa(supabase.from('financeiro_lancamentos').select('id, data, descricao, valor_realizado').eq('tipo', 'saida').gte('data', ini).lte('data', fim) as any, 'valor_realizado').limit(50),
          supabase.from('servicos_custos').select('id, item, valor, quantidade, data_compra, servico_id').gte('data_compra', ini).lte('data_compra', fim).limit(1000),
        ]);
        for (const r of [pg, lc, cu]) if (r.error) throw r.error;
        out = [
          ...(pg.data || []).map((x: any) => ({ ref_tipo: 'servico_pagamento', ref_id: x.id, data: x.data_pagamento, descricao: `${x.tipo} · OS ${x.servico_id}`, valor: Number(x.valor) })),
          ...(lc.data || []).map((x: any) => ({ ref_tipo: 'lancamento', ref_id: x.id, data: x.data, descricao: x.descricao, valor: Number(x.valor_realizado) })),
          ...(cu.data || []).map((x: any) => ({ ref_tipo: 'servico_custo', ref_id: x.id, data: x.data_compra, descricao: `${x.item}${Number(x.quantidade) !== 1 ? ` (${x.quantidade}×)` : ''} · OS ${x.servico_id}`, valor: valorCusto(x) }))
            .filter((c: Candidato) => v <= 0 || Math.abs(c.valor - v) < 0.005).slice(0, 50),
        ];
      } else {
        let q: any = supabase.from('extrato_linhas').select('id, origem, data, movimento, descricao, valor').eq('status', 'pendente').gte('data', ini).lte('data', fim);
        if (v > 0) q = q.or(`valor.eq.${v},valor.eq.${-v}`);
        const { data, error } = await q.limit(50);
        if (error) throw error;
        out = (data || []).map((x: any) => ({ ref_tipo: 'extrato_linha', ref_id: x.id, data: x.data, descricao: `${x.origem === 'inter' ? 'Inter' : x.origem === 'stone_vendas' ? 'Venda Stone' : 'Stone'} · ${x.movimento} ${x.descricao}`, valor: Number(x.valor) }));
      }
      if (doExtrato && out.length) {
        const { data: ja } = await supabase.from('conciliacao_vinculos').select('ref_id').in('ref_id', out.map(c => c.ref_id));
        const set = new Set((ja || []).map(j => j.ref_id));
        out = out.filter(c => !set.has(c.ref_id));
      }
      return out;
    },
  });
  const salvar = async () => {
    if (!p || !sel) return;
    setSaving(true);
    try {
      if (doExtrato) await vincularManual(p.ref_id, sel.ref_tipo, sel.ref_id, sel.valor);
      else await vincularManual(sel.ref_id, p.ref_tipo, p.ref_id, Number(p.valor));
      toast.success('Vinculado'); invalidar(); onClose();
    } catch (e: any) { toast.error(e?.message || 'Erro ao vincular'); } finally { setSaving(false); }
  };
  return <Dialog open={!!p} onOpenChange={o => !o && onClose()}>
    <DialogContent className="max-w-lg bg-popover border-border">
      <DialogHeader><DialogTitle>Vincular {doExtrato ? 'a um registro da plataforma' : 'a uma linha do extrato'}</DialogTitle></DialogHeader>
      {p && <p className="text-sm text-muted-foreground">{br(p.data)} · {p.descricao} · {formatCurrency(Number(p.valor))}</p>}
      {pre && sel?.ref_id === pre.ref_id && <p className="rounded border border-primary bg-primary/10 p-2 text-sm">Selecionado: {pre.rotulo} · {formatCurrency(pre.valor)}</p>}
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Valor (0 = qualquer)</Label><CurrencyInput value={valor} onChange={setValor} className="bg-card" /></div>
        <div><Label htmlFor="janela">Janela (± dias)</Label><Input id="janela" type="number" min={0} max={60} value={janela} onChange={e => setJanela(Math.max(0, Number(e.target.value) || 0))} className="bg-card" /></div>
      </div>
      <div className="max-h-72 overflow-y-auto space-y-1" role="listbox" aria-label="Candidatos">
        {isLoading ? <p className="text-sm text-muted-foreground">Buscando...</p> : !cands.length ? <p className="text-sm text-muted-foreground">Nenhum registro encontrado.</p> :
          cands.map(c => <button key={c.ref_tipo + c.ref_id} type="button" role="option" aria-selected={sel?.ref_id === c.ref_id} onClick={() => setSel(c)}
            className={`w-full rounded border p-2 text-left text-sm ${sel?.ref_id === c.ref_id ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted/40'}`}>
            <span className="text-xs text-muted-foreground">{ROTULO[c.ref_tipo]} · {br(c.data)}</span>
            <span className="flex justify-between gap-2"><span className="truncate">{c.descricao}</span><span className="font-medium shrink-0">{formatCurrency(c.valor)}</span></span>
          </button>)}
      </div>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={!sel || saving}>Vincular</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function IgnorarDialog({ p, onClose }: { p: Pendencia | null; onClose: () => void }) {
  const invalidar = useInvalidar();
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (p) setMotivo(''); }, [p]);
  const salvar = async () => {
    if (!p || !motivo.trim()) return;
    setSaving(true);
    try {
      if (p.ref_tipo === 'extrato_linha') {
        const { error } = await supabase.from('extrato_linhas').update({ status: 'ignorado', motivo_ignorado: motivo.trim() }).eq('id', p.ref_id);
        if (error) throw error;
      } else await vincularManual(null, p.ref_tipo, p.ref_id, Number(p.valor), 'ignorado', motivo.trim());
      toast.success('Pendência ignorada'); invalidar(); onClose();
    } catch (e: any) { toast.error(e?.message || 'Erro'); } finally { setSaving(false); }
  };
  return <Dialog open={!!p} onOpenChange={o => !o && onClose()}>
    <DialogContent className="max-w-sm bg-popover border-border">
      <DialogHeader><DialogTitle>Ignorar pendência</DialogTitle></DialogHeader>
      {p && <p className="text-sm text-muted-foreground">{p.descricao} · {formatCurrency(Number(p.valor))}</p>}
      <div><Label htmlFor="motivo-ignorar">Motivo (obrigatório)</Label><Textarea id="motivo-ignorar" value={motivo} onChange={e => setMotivo(e.target.value)} className="bg-card" /></div>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={!motivo.trim() || saving}>Ignorar</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function SalvarApelidoDialog({ p, texto, onClose }: { p: Pendencia | null; texto: string; onClose: () => void }) {
  const qc = useQueryClient();
  const invalidar = useInvalidar();
  const [forn, setForn] = useState<FornecedorCadastro | null>(null);
  const [apelido, setApelido] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (p) { setForn(null); setApelido(texto); } }, [p, texto]);
  const salvar = async () => {
    if (!p || !forn || !apelido.trim()) return;
    setSaving(true);
    try {
      const fresh = await buscarFornecedores();
      const atual = fresh.find(f => f.id === forn.id) ?? forn;
      const conflito = encontrarConflitoApelido([apelido.trim()], fresh, atual.id);
      if (conflito) throw new Error(`O apelido "${conflito.apelido}" já pertence a ${conflito.fornecedor.nome}.`);
      const apelidos = [...atual.fornecedor_apelidos.map(a => a.apelido), apelido.trim()];
      const { nome, telefone, endereco, itens_fornecidos, tipo, categoria_padrao_id, origem_padrao_id, ativo } = atual;
      const { error } = await supabase.rpc('salvar_fornecedor_com_apelidos', { p_id: atual.id, p_dados: { nome, telefone, endereco, itens_fornecidos, tipo, categoria_padrao_id, origem_padrao_id, ativo }, p_apelidos: apelidos });
      if (error) throw error;
      const { error: e2 } = await supabase.from('extrato_linhas').update({ fornecedor_id: atual.id }).eq('id', p.ref_id);
      if (e2) throw e2;
      qc.invalidateQueries({ queryKey: ['fornecedores'] });
      toast.success('Apelido salvo'); invalidar(); onClose();
    } catch (e: any) { toast.error(e?.message || 'Erro ao salvar apelido'); } finally { setSaving(false); }
  };
  return <Dialog open={!!p} onOpenChange={o => !o && onClose()}>
    <DialogContent className="max-w-md bg-popover border-border">
      <DialogHeader><DialogTitle>Salvar apelido de extrato</DialogTitle></DialogHeader>
      <div className="space-y-3">
        <div><Label>Fornecedor/Favorecido</Label><FavorecidoCombobox value={forn?.id ?? null} onSelect={setForn} /></div>
        <div><Label htmlFor="apelido-extrato">Texto do extrato (apelido)</Label><Input id="apelido-extrato" value={apelido} onChange={e => setApelido(e.target.value)} className="bg-card" /></div>
      </div>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={salvar} disabled={!forn || !apelido.trim() || saving}>Salvar apelido</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
