import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

const migration = readFileSync(resolve('supabase/migrations/20261202231525_e27e1970-faf7-4f9c-be42-15835cedae55.sql'), 'utf8');

describe('compatibilidade com pg_safeupdate', () => {
  it.each(['_imp', '_canc', '_grp', '_dias'])('limpa %s com WHERE explícito', table => {
    const deletes = migration.match(new RegExp(`DELETE\\s+FROM\\s+${table}\\b[^;]*;`, 'gi')) ?? [];
    expect(deletes).toHaveLength(1);
    expect(deletes[0]).toMatch(/\bWHERE\s+true\s*;/i);
  });

  it('exclusões e alterações Supabase-js têm filtro em todos os fluxos', () => {
    const filters = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'is', 'like', 'ilike', 'match', 'not', 'or', 'filter', 'contains', 'containedBy', 'overlaps', 'textSearch']);
    const unsafe: string[] = [];
    let checked = 0;
    const scan = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const file = resolve(dir, entry.name);
        if (entry.isDirectory()) { if (entry.name !== 'test') scan(file); continue; }
        if (!/\.tsx?$/.test(file)) continue;
        const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
        const visit = (node: ts.Node) => {
          if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
            && ['delete', 'update'].includes(node.expression.name.text)) {
            let outer: ts.Node = node;
            let filtered = false;
            while (outer.parent && (ts.isPropertyAccessExpression(outer.parent) || ts.isCallExpression(outer.parent))) {
              outer = outer.parent;
              if (ts.isCallExpression(outer) && ts.isPropertyAccessExpression(outer.expression)
                && filters.has(outer.expression.name.text) && outer.arguments.length > 0) filtered = true;
            }
            if (/\.from\s*\(/.test(node.getText(ast))) {
              checked++;
              if (!filtered) unsafe.push(`${file}:${ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1}`);
            }
          }
          ts.forEachChild(node, visit);
        };
        visit(ast);
      }
    };
    scan(resolve('src'));
    scan(resolve('supabase/functions'));
    expect(checked).toBeGreaterThan(0);
    expect(unsafe).toEqual([]);
  });
});