// Entrada da Edge Function: mesmo motor do servidor, chamado pelo agendamento do banco.
import { createHash, timingSafeEqual } from 'node:crypto';
import { configurar } from './index.js';
import { sincronizarTodas } from './sincronizar.js';
const h = t => createHash('sha256').update(String(t)).digest();
export function criarFuncao(env, pg, extra) {
  const esquema = env.DB_ESQUEMA || 'prestacao'; if (!/^[a-z][a-z0-9_]{0,40}$/.test(esquema)) throw new Error('DB_ESQUEMA inválido.');
  pg.types.setTypeParser(20, Number); pg.types.setTypeParser(1082, v => v);
  const cfg = configurar(env, extra);
  return async req => {
    const dito = req.headers.get('x-chave-agendamento') || '';
    if (req.method !== 'POST' || !env.CHAVE_AGENDAMENTO || env.CHAVE_AGENDAMENTO.length < 24 || !timingSafeEqual(h(dito), h(env.CHAVE_AGENDAMENTO))) return new Response('{"erro":"não autorizado"}', { status: 401 });
    const pool = new pg.Pool({ connectionString: env.SUPABASE_DB_URL || env.DATABASE_URL, max: 2, verify: (c, pronto) => c.query(`set search_path to ${esquema}`).then(() => pronto(), pronto) }); pool.on('error', () => {});
    const db = { consulta: (q, p) => pool.query(q, p), async transacao(f) { const c = await pool.connect(); try { await c.query('begin'); const r = await f((q, p) => c.query(q, p)); await c.query('commit'); return r; } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); } } };
    try { return Response.json({ contas: await sincronizarTodas({ db, ...cfg }, { prazoMs: Number(env.PRAZO_MS) || 50e3 }) }); }
    catch (e) { console.error('sincronização', e.message); return new Response('{"erro":"falha na sincronização"}', { status: 500 }); } finally { await pool.end().catch(() => {}); }
  };
}
