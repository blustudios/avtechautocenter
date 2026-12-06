import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Plug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InterApiCard } from '@/components/fechamento/InterApiCard';
import { EmailImportCard } from '@/components/fechamento/EmailImportCard';
import { EmailInboundConfig } from '@/components/configuracoes/EmailInboundConfig';

export default function ConfigIntegracoes() {
  const navigate = useNavigate();
  return <div className="space-y-6 animate-fade-in">
    <div className="flex items-center gap-3 mb-2">
      <Button variant="ghost" size="sm" onClick={() => navigate('/configuracoes')} className="gap-1"><ArrowLeft className="w-4 h-4" /> Voltar</Button>
      <Plug className="w-6 h-6 text-primary" />
      <h1 className="text-2xl font-bold text-foreground">Integrações</h1>
    </div>
    <div className="grid gap-4 max-w-3xl">
      <InterApiCard />
      <EmailImportCard />
      <EmailInboundConfig />
    </div>
  </div>;
}
