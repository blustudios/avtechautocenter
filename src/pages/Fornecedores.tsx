import { useState } from 'react';
import { useFornecedores, TIPOS_FORNECEDOR, type FornecedorCadastro } from '@/hooks/useFornecedores';
import { FornecedorCadastroDialog } from '@/components/fornecedores/FornecedorCadastroDialog';
import { normalizarTexto } from '@/lib/fornecedores/match';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Search } from 'lucide-react';
export default function Fornecedores() {
  const { data: list = [], isLoading, error } = useFornecedores();
  const [search, setSearch] = useState('');
  const [tipo, setTipo] = useState('todos');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FornecedorCadastro | null>(null);
  const filtered = list.filter(f => (tipo === 'todos' || f.tipo === tipo) && normalizarTexto([f.nome, ...f.fornecedor_apelidos.map(a => a.apelido)].join(' ')).includes(normalizarTexto(search)));
  return <div className="space-y-6 animate-fade-in">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"><h1 className="text-2xl font-bold text-foreground">Fornecedores e Favorecidos</h1><Button onClick={() => { setEditing(null); setShowForm(true); }}><Plus className="h-4 w-4 mr-2" />Novo fornecedor/favorecido</Button></div>
    <div className="flex flex-col sm:flex-row gap-2"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input aria-label="Buscar fornecedor ou apelido" placeholder="Buscar nome ou apelido..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9 bg-card" /></div><Select value={tipo} onValueChange={setTipo}><SelectTrigger aria-label="Filtrar por tipo" className="sm:w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todos os tipos</SelectItem>{Object.entries(TIPOS_FORNECEDOR).map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent></Select></div>
    <div className="space-y-2">
      {filtered.map(f => <Button variant="outline" key={f.id} onClick={() => { setEditing(f); setShowForm(true); }} className={`w-full h-auto p-4 text-left justify-start bg-card font-normal ${f.ativo ? '' : 'opacity-60'}`}><div className="min-w-0 w-full space-y-2"><div className="flex flex-wrap items-center gap-2"><span className="text-foreground font-medium break-words min-w-0">{f.nome}</span><Badge variant="outline">{TIPOS_FORNECEDOR[f.tipo as keyof typeof TIPOS_FORNECEDOR]}</Badge>{!f.ativo && <Badge variant="secondary">Inativo</Badge>}</div><div className="flex flex-wrap gap-1">{f.fornecedor_apelidos.map(a => <Badge key={a.id} variant="secondary" className="max-w-full whitespace-normal break-words text-xs">{a.apelido}</Badge>)}</div><p className="text-sm text-muted-foreground">{f.telefone || '—'}</p>{f.itens_fornecidos && <p className="text-xs text-muted-foreground whitespace-normal break-words">{f.itens_fornecidos}</p>}</div></Button>)}
      {isLoading && <p className="text-muted-foreground py-8">Carregando...</p>}
      {error && <p role="alert" className="text-destructive">Não foi possível carregar os fornecedores/favorecidos.</p>}
      {!isLoading && !error && !filtered.length && <p className="text-center text-muted-foreground py-12">Nenhum fornecedor/favorecido encontrado.</p>}
    </div><FornecedorCadastroDialog open={showForm} onOpenChange={setShowForm} fornecedor={editing} />
  </div>;
}
