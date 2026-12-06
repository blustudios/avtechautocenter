import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

const INTERVALO = 5 * 60 * 1000;

/** Detects a newer deploy (public version.json) and reloads, or warns when a dialog is open. */
export function VersionGuard() {
  const [novaVersao, setNovaVersao] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let parado = false;
    const checar = async () => {
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!r.ok) return;
        const { build } = await r.json();
        if (parado || !build || build === __BUILD_ID__) return;
        if (document.querySelector('[role="dialog"], [role="alertdialog"]')) setNovaVersao(true);
        else window.location.reload();
      } catch { /* offline: try again later */ }
    };
    const foco = () => { if (document.visibilityState === 'visible') checar(); };
    const t = window.setInterval(checar, INTERVALO);
    window.addEventListener('focus', foco);
    document.addEventListener('visibilitychange', foco);
    return () => { parado = true; clearInterval(t); window.removeEventListener('focus', foco); document.removeEventListener('visibilitychange', foco); };
  }, []);

  if (!novaVersao) return null;
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 rounded-lg border border-primary bg-card px-4 py-3 shadow-lg">
      <span className="text-sm">Nova versão disponível — salve e recarregue</span>
      <Button size="sm" onClick={() => window.location.reload()}>Recarregar</Button>
    </div>
  );
}
