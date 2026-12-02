import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Check, ChevronsUpDown } from 'lucide-react';
import { normalizarTexto } from '@/lib/fornecedores/match';
import { useFornecedores, type FornecedorCadastro } from '@/hooks/useFornecedores';
interface Props { value: string | null; onSelect: (f: FornecedorCadastro) => void; titulo?: string; }
export function FavorecidoCombobox({ value, onSelect, titulo }: Props) {
  const [open, setOpen] = useState(false);
  const { data: fornecedores = [], isLoading, error } = useFornecedores();
  const selected = fornecedores.find(f => f.id === value);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button variant="outline" role="combobox" aria-label="Título" aria-expanded={open} className="w-full justify-between bg-card font-normal min-w-0">
      <span className="truncate">{selected?.nome || titulo || 'Selecionar fornecedor/favorecido...'}</span><ChevronsUpDown className="h-4 w-4 shrink-0 ml-2" />
    </Button></PopoverTrigger>
    <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start"><Command filter={(value, search) => normalizarTexto(value).includes(normalizarTexto(search)) ? 1 : 0}>
      <CommandInput placeholder="Buscar nome ou apelido..." />
      <CommandList><CommandEmpty>{isLoading ? 'Carregando...' : error ? 'Não foi possível carregar os cadastros.' : 'Nenhum fornecedor/favorecido ativo.'}</CommandEmpty><CommandGroup>
        {fornecedores.filter(f => f.ativo).map(f => <CommandItem key={f.id} value={[f.nome, ...f.fornecedor_apelidos.map(a => a.apelido)].join(' ')} onSelect={() => { onSelect(f); setOpen(false); }}>
          <Check className={`mr-2 h-4 w-4 shrink-0 ${value === f.id ? 'opacity-100' : 'opacity-0'}`} /><span className="min-w-0"><span className="block break-words">{f.nome}</span><span className="block text-xs text-muted-foreground break-words">{f.fornecedor_apelidos.map(a => a.apelido).join(' · ')}</span></span>
        </CommandItem>)}
      </CommandGroup></CommandList>
    </Command></PopoverContent>
  </Popover>;
}
