import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const CHAVE = 'email_inbound_endereco';

export function EmailInboundConfig() {
  const [valor, setValor] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    supabase.from('config_integracoes').select('valor').eq('chave', CHAVE).maybeSingle()
      .then(({ data }) => { if (typeof data?.valor === 'string') setValor(data.valor); setLoading(false); });
  }, []);
  const salvar = async () => {
    const v = valor.trim();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { toast.error('Informe um e-mail válido'); return; }
    setSaving(true);
    const { error } = await supabase.from('config_integracoes').upsert({ chave: CHAVE, valor: v, updated_at: new Date().toISOString() }, { onConflict: 'chave' });
    setSaving(false);
    if (error) toast.error('Erro ao salvar endereço'); else toast.success('Endereço salvo');
  };
  return <div className="bg-card border border-border rounded-lg p-5 space-y-4 max-w-xl">
    <div className="flex items-center gap-2"><Mail className="w-5 h-5 text-primary" /><h2 className="font-semibold text-foreground">Importação de extratos por e-mail</h2></div>
    <div className="space-y-1.5">
      <Label htmlFor="email-inbound">Endereço de recebimento (Postmark)</Label>
      <Input id="email-inbound" type="email" placeholder="xxxx@inbound.postmarkapp.com" value={valor} onChange={e => setValor(e.target.value)} disabled={loading} />
      <p className="text-xs text-muted-foreground">Aparece na tela Fechamento do dia para quem for enviar os extratos.</p>
    </div>
    <Button onClick={salvar} disabled={loading || saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
  </div>;
}
