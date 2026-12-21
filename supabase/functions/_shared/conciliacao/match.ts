/** Keep identical to public.normalizar_texto: fixed accent map, punctuation becomes spaces. */
export function normalizarTexto(texto: string): string {
  const acentos = 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ';
  const letras = 'aaaaaaeeeeiiiiooooouuuucnyy';
  return texto.toLowerCase().split('').map(c => {
    const index = acentos.indexOf(c);
    return index < 0 ? c : letras[index];
  }).join('').replace(/[^a-z0-9 ]/g, ' ').replace(/ +/g, ' ').trim();
}
export interface ApelidoExtrato {
  fornecedor_id: string;
  apelido_normalizado: string;
}
/** Returns the supplier ID; longer aliases win. Empty aliases never match. */
export function encontrarFornecedorPorTextoExtrato(texto: string, apelidos: ApelidoExtrato[]): string | null {
  const normalizado = normalizarTexto(texto);
  const palavras = new Set(normalizado.split(' '));
  const matches = apelidos.filter(a => {
    if (!a.apelido_normalizado) return false;
    const tokens = a.apelido_normalizado.split(' ').filter(w => w.length >= 3);
    return normalizado.includes(a.apelido_normalizado) || (tokens.length > 0 && tokens.every(w => palavras.has(w)));
  });
  matches.sort((a, b) => b.apelido_normalizado.length - a.apelido_normalizado.length || a.fornecedor_id.localeCompare(b.fornecedor_id));
  if (matches[0] && matches.some(a => a.apelido_normalizado.length === matches[0].apelido_normalizado.length && a.fornecedor_id !== matches[0].fornecedor_id)) return null;
  return matches[0]?.fornecedor_id ?? null;
}
export function encontrarConflitoApelido<T extends { id: string; nome: string; fornecedor_apelidos: ApelidoExtrato[] }>(
  apelidos: string[], fornecedores: T[], id: string | null,
): { apelido: string; fornecedor: T } | null {
  for (const apelido of apelidos) {
    const chave = normalizarTexto(apelido);
    const fornecedor = fornecedores.find(f => f.id !== id && f.fornecedor_apelidos.some(a => a.apelido_normalizado === chave));
    if (fornecedor) return { apelido, fornecedor };
  }
  return null;
}
export function nomesParecidos(a: string, b: string): boolean {
  const x = normalizarTexto(a), y = normalizarTexto(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 5) return false;
  if (x.includes(y) || y.includes(x)) return true;
  // Levenshtein, with a conservative threshold to avoid noisy warnings.
  let row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    row = next;
  }
  return row[y.length] / Math.max(x.length, y.length) <= 0.15;
}
