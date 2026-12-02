import type { ResumoDia } from '@/hooks/useFechamento';

export const STATUS_DIA: Record<ResumoDia['status'], { label: string; cls: string }> = {
  sem_extrato: { label: 'Sem extrato', cls: 'bg-muted text-muted-foreground border-border' },
  pendente: { label: 'Pendente', cls: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/40' },
  conciliado: { label: 'Conciliado', cls: 'bg-green-500/15 text-green-300 border-green-500/40' },
  fechado: { label: 'Fechado', cls: 'bg-primary/20 text-primary border-primary/50' },
};
