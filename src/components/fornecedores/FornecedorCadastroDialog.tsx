import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { buscarFornecedores, useFornecedores, TIPOS_FORNECEDOR, type FornecedorCadastro } from '@/hooks/useFornecedores';
import { useCategorias, useOrigens } from '@/hooks/financeiro/useFinanceiroData';
import { encontrarConflitoApelido, nomesParecidos, normalizarTexto } from '@/lib/fornecedores/match';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { X, Plus } from 'lucide-react';
import { formatPhone } from '@/lib/format';
import { toast } from 'sonner';
const empty = { nome: '', telefone: '', endereco: '', itens_fornecidos: '', tipo: 'fornecedor', categoria_padrao_id: '', origem_padrao_id: '', ativo: true };
interface Props { open: boolean; onOpenChange: (open: boolean) => void; fornecedor?: FornecedorCadastro | null; initialName?: string; }
export function FornecedorCadastroDialog({ open, onOpenChange, fornecedor, initialName = '' }: Props) {
  const qc = useQueryClient();
  const { data: fornecedores = [] } = useFornecedores();
  const { data: categorias = [] } = useCategorias();
  const { data: origens = [] } = useOrigens();
  const [form, setForm] = useState(empty);
  const [apelidos, setApelidos] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (!open) return;
    setForm(fornecedor ? { nome: fornecedor.nome, telefone: fornecedor.telefone || '', endereco: fornecedor.endereco || '', itens_fornecidos: fornecedor.itens_fornecidos || '', tipo: fornecedor.tipo, categoria_padrao_id: fornecedor.categoria_padrao_id || '', origem_padrao_id: fornecedor.origem_padrao_id || '', ativo: fornecedor.ativo } : { ...empty, nome: initialName });
    setApelidos(fornecedor?.fornecedor_apelidos.map(a => a.apelido) || []); setInput(''); setErro('');
  }, [open, fornecedor, initialName]);
  const semelhante = fornecedores.find(f => f.id !== fornecedor?.id && nomesParecidos(form.nome, f.nome));
  const add = () => {
    const value = input.trim();
    if (!normalizarTexto(value)) { setErro('Apelido deve conter letras ou números.'); return; }
    if (!apelidos.some(a => normalizarTexto(a) === normalizarTexto(value))) setApelidos([...apelidos, value]);
    setInput(''); setErro('');
  };
  const save = async () => {
    if (!form.nome.trim()) { setErro('Nome obrigatório.'); return; }
    const pending = input.trim();
    if (pending && !normalizarTexto(pending)) { setErro('Apelido deve conter letras ou números.'); return; }
    const all = [...apelidos];
    if (pending && !all.some(a => normalizarTexto(a) === normalizarTexto(pending))) all.push(pending);
    setSaving(true); setErro('');
    try {
      const fresh = await buscarFornecedores();
      const conflito = encontrarConflitoApelido(all, fresh, fornecedor?.id ?? null);
      if (conflito) throw new Error(`O apelido "${conflito.apelido}" já pertence a ${conflito.fornecedor.nome}.`);
      const { error } = await supabase.rpc('salvar_fornecedor_com_apelidos', { p_id: fornecedor?.id ?? null, p_dados: form, p_apelidos: all });
      if (error) {
        const raced = encontrarConflitoApelido(all, await buscarFornecedores(), fornecedor?.id ?? null);
        throw new Error(raced ? `O apelido "${raced.apelido}" já pertence a ${raced.fornecedor.nome}.` : error.message);
      }
      await qc.invalidateQueries({ queryKey: ['fornecedores'] });
      toast.success('Fornecedor/favorecido salvo!'); onOpenChange(false);
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar.'); }
    finally { setSaving(false); }
  };
  return <Dialog open={open} onOpenChange={v => { if (!saving) onOpenChange(v); }}><DialogContent className="max-h-[90vh] overflow-y-auto bg-popover"><DialogHeader><DialogTitle>{fornecedor ? 'Editar fornecedor/favorecido' : 'Novo fornecedor/favorecido'}</DialogTitle></DialogHeader>
    <div className="space-y-4">
      <div><Label htmlFor="fav-nome">Nome</Label><Input id="fav-nome" value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} /></div>
      {semelhante && <p role="status" className="text-sm text-primary">Já existe um nome parecido: {semelhante.nome}. Confira antes de salvar.</p>}
      <div><Label>Tipo</Label><Select value={form.tipo} onValueChange={tipo => setForm({ ...form, tipo })}><SelectTrigger aria-label="Tipo"><SelectValue /></SelectTrigger><SelectContent>{Object.entries(TIPOS_FORNECEDOR).map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent></Select></div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div><Label>Categoria padrão</Label><Select value={form.categoria_padrao_id || 'nenhuma'} onValueChange={v => setForm({ ...form, categoria_padrao_id: v === 'nenhuma' ? '' : v })}><SelectTrigger aria-label="Categoria padrão"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="nenhuma">Nenhuma</SelectItem>{categorias.filter(c => c.nome !== 'Custos de Serviço').map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent></Select></div>
        <div><Label>Origem padrão</Label><Select value={form.origem_padrao_id || 'nenhuma'} onValueChange={v => setForm({ ...form, origem_padrao_id: v === 'nenhuma' ? '' : v })}><SelectTrigger aria-label="Origem padrão"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="nenhuma">Nenhuma</SelectItem>{origens.filter(o => o.tipo === 'saida').map(o => <SelectItem key={o.id} value={o.id}>{o.nome}</SelectItem>)}</SelectContent></Select></div>
      </div>
      <div><Label htmlFor="fav-apelido">Como aparece no extrato</Label><div className="flex gap-2"><Input id="fav-apelido" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><Button type="button" variant="outline" size="icon" aria-label="Adicionar apelido" title="Adicionar apelido" onClick={add}><Plus className="h-4 w-4" /></Button></div><div className="flex flex-wrap gap-1 mt-2">{apelidos.map(a => <Badge key={normalizarTexto(a)} variant="secondary" className="max-w-full gap-1"><span className="break-words min-w-0">{a}</span><Button type="button" variant="ghost" size="icon" className="h-5 w-5 shrink-0" title={`Remover ${a}`} aria-label={`Remover ${a}`} onClick={() => setApelidos(apelidos.filter(v => v !== a))}><X className="h-3 w-3" /></Button></Badge>)}</div></div>
      <div><Label htmlFor="fav-telefone">Telefone</Label><Input id="fav-telefone" value={form.telefone} onChange={e => setForm({ ...form, telefone: formatPhone(e.target.value) })} /></div>
      <div><Label htmlFor="fav-endereco">Endereço</Label><Input id="fav-endereco" value={form.endereco} onChange={e => setForm({ ...form, endereco: e.target.value })} /></div>
      <div><Label htmlFor="fav-itens">Itens fornecidos</Label><Textarea id="fav-itens" value={form.itens_fornecidos} onChange={e => setForm({ ...form, itens_fornecidos: e.target.value })} /></div>
      <div className="flex items-center gap-2"><Checkbox id="fav-ativo" checked={form.ativo} onCheckedChange={v => setForm({ ...form, ativo: v === true })} /><Label htmlFor="fav-ativo">Ativo</Label></div>
      {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    </div><DialogFooter><Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button><Button disabled={saving} onClick={save}>{saving ? 'Salvando...' : 'Salvar'}</Button></DialogFooter>
  </DialogContent></Dialog>;
}
