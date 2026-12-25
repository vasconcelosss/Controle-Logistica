// Um só esquema, dois motores: PostgreSQL externo (DATABASE_URL) ou PostgreSQL embutido (PGlite) gravado em disco.
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { PERMISSOES, PERFIS } from '../shared/regras.js';

/** Bancos do Supabase só são aceitos com conexão cifrada e certificado conferido. */
export const caPadrao = async url => /@[^@/]*\.supabase\.(?:com|co)(?::|\/)/.test(url || '') ? readFile(new URL('./certificados/supabase-ca-2021.crt', import.meta.url), 'utf8') : undefined;
/** esquema: pasta lógica das tabelas dentro do banco. Num Supabase que já tem dados, use um nome próprio (ex.: prestacao) para não tocar nas tabelas existentes. */
export async function abrirBanco({ url, pasta, esquema = 'public', ca }) {
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(esquema)) throw new Error('DB_ESQUEMA inválido: use letras minúsculas, números e _.');
  ca ||= await caPadrao(url);
  let bruto;
  if (url) {
    const { default: pg } = await import('pg');
    pg.types.setTypeParser(20, Number); pg.types.setTypeParser(1082, v => v);
    const pool = new pg.Pool({ connectionString: url, max: 10, ...(ca ? { ssl: { ca } } : {}), ...(esquema === 'public' ? {} : { verify: (c, pronto) => c.query(`set search_path to ${esquema}`).then(() => pronto(), pronto) }) });
    pool.on('error', e => console.error('conexão com o banco', e.message));
    bruto = {
      consulta: (q, p) => pool.query(q, p), script: q => pool.query(q), fechar: () => pool.end(),
      async transacao(f) {
        const c = await pool.connect();
        try { await c.query('begin'); const r = await f((q, p) => c.query(q, p)); await c.query('commit'); return r; }
        catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
      },
    };
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    if (pasta) await mkdir(pasta, { recursive: true });
    const db = await PGlite.create({ dataDir: pasta || undefined, parsers: { 20: Number, 1082: v => v } });
    const n = r => ({ rows: r.rows, rowCount: r.affectedRows || r.rows.length });
    bruto = {
      consulta: async (q, p) => n(await db.query(q, p)), script: q => db.exec(q), fechar: () => db.close(),
      transacao: f => db.transaction(tx => f(async (q, p) => n(await tx.query(q, p)))),
    };
  }
  if (esquema !== 'public') { await bruto.script(`create schema if not exists ${esquema}`); if (!url) await bruto.script(`set search_path to ${esquema}`); }
  await migrar(bruto, esquema);
  return {
    ...bruto,
    /** Executa f dentro das regras de acesso do usuário: papel restrito + RLS. */
    comoUsuario: (uid, f) => bruto.transacao(async q => {
      await q("select set_config('app.uid', $1, true)", [String(uid)]);
      await q('set local role app_usuario');
      return f(q);
    }),
  };
}

async function migrar(db, esquema) {
  await db.script('create table if not exists migracoes (arquivo text primary key, em timestamptz not null default now())');
  const pasta = new URL('../db/', import.meta.url), feitas = new Set((await db.consulta('select arquivo from migracoes')).rows.map(r => r.arquivo));
  for (const arq of (await readdir(pasta)).filter(a => a.endsWith('.sql')).sort()) {
    if (feitas.has(arq)) continue;
    await db.script(`begin;\n${(await readFile(new URL(arq, pasta), 'utf8')).replaceAll('search_path = public,', `search_path = ${esquema},`).replaceAll('on schema public', `on schema ${esquema}`)}\n;insert into migracoes (arquivo) values ('${arq}'); commit;`);
  }
  await db.transacao(async q => {
    for (const p of PERFIS) await q('insert into perfis values ($1, $2) on conflict (id) do update set nome = excluded.nome', [p.id, p.nome]);
    for (const p of PERMISSOES) {
      const { rowCount } = await q('insert into permissoes values ($1, $2, $3, $4) on conflict do nothing', [p.id, p.grupo, p.descricao, p.ordem]);
      if (rowCount) for (const f of p.perfis) await q('insert into perfil_permissoes values ($1, $2) on conflict do nothing', [f, p.id]); // só na primeira vez: ajustes do administrador são preservados
    }
  });
}

export async function semearExemplo(db, exemplo, usuarios) {
  await db.transacao(async q => {
    const inserir = async (tabela, linhas) => {
      for (const l of linhas) { const c = Object.keys(l); await q(`insert into ${tabela} (${c.join(',')}) values (${c.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(l)); }
      if (linhas.length) await q(`select setval(pg_get_serial_sequence('${tabela}', 'id'), $1)`, [linhas.length]);
    };
    await inserir('usuarios', usuarios); await inserir('operacoes', exemplo.operacoes); await inserir('adiantamentos', exemplo.adiantamentos);
    await inserir('adiantamento_itens', exemplo.itens); await inserir('notas', exemplo.notas.map(({ anexo, ...n }) => n));
    await inserir('despesas', exemplo.despesas); await inserir('pagamentos', exemplo.pagamentos); await inserir('devolucoes', exemplo.devolucoes);
    await q('delete from historico'); await inserir('historico', exemplo.historico);
  });
}
