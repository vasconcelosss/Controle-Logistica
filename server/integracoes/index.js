// Conexão das contas (OAuth), abertura de arquivos e agendamento interno.
import { createHash, randomBytes } from 'node:crypto';
import { Erro } from '../erro.js';
import { criarCofre } from './cofre.js';
import { ErroProvedor, ehGoogle, google, microsoft } from './provedores.js';
import { sincronizarConta, sincronizarTodas } from './sincronizar.js';
const h = t => createHash('sha256').update(t).digest('hex'), sorteio = () => randomBytes(32).toString('base64url');

/** Lê a configuração do ambiente. Sem as variáveis, a integração fica desligada e o resto do sistema segue normal. */
export function configurar(env, extra = {}) {
  const site = (env.ENDERECO_PUBLICO || '').replace(/\/$/, ''), p = {}, volta = n => `${site}/api/integracoes/${n}/retorno`;
  if (!site || !env.CHAVE_INTEGRACOES) return { provedores: p, cofre: null };
  if (!/^https:\/\//.test(site) && !/^http:\/\/localhost(:\d+)?$/.test(site)) throw new Error('ENDERECO_PUBLICO precisa começar com https:// (ou http://localhost em teste).');
  if (env.MICROSOFT_CLIENTE_ID && env.MICROSOFT_CLIENTE_SEGREDO) p.microsoft = microsoft({ id: env.MICROSOFT_CLIENTE_ID, segredo: env.MICROSOFT_CLIENTE_SEGREDO, locatario: env.MICROSOFT_LOCATARIO || 'organizations', retorno: volta('microsoft'), ...extra.microsoft });
  if (env.GOOGLE_CLIENTE_ID && env.GOOGLE_CLIENTE_SEGREDO) p.google = google({ id: env.GOOGLE_CLIENTE_ID, segredo: env.GOOGLE_CLIENTE_SEGREDO, retorno: volta('google'), ...extra.google });
  return { provedores: p, cofre: criarCofre(env.CHAVE_INTEGRACOES), cnpjsProprios: (env.CNPJS_PROPRIOS || '').split(',').map(c => c.replace(/\D/g, '')).filter(Boolean), minutos: Number(env.SINCRONIZAR_A_CADA) || 0 };
}

export function criarIntegracoes(db, cfg) {
  const deps = { db, ...cfg }, { provedores, cofre } = cfg, nomes = { microsoft: 'E-mail', google: 'Google Drive' };
  const provedor = n => (Object.hasOwn(nomes, n) && provedores[n]) || (() => { throw new Erro(409, cfg.demo ? 'Na demonstração não há conta real ligada. Os itens são exemplos.' : `${nomes[n] || 'Esta integração'} ainda não foi configurado no servidor. Veja "Integrações" no LEIA-ME.`); })();
  const anotar = (uid, acao, det) => db.transacao(async q => { await q("select set_config('app.uid', $1, true)", [String(uid)]); await q('select registrar(null, $1, $2)', [acao, det]); });
  const abrirConta = async id => { const c = (await db.consulta('select * from contas_conectadas where id = $1', [id])).rows[0]; if (!c?.segredo) throw new Erro(409, 'O arquivo original não está disponível: a conta de origem foi desconectada.'); const dono = `${c.usuario_id}:${c.provedor}`; return provedor(c.provedor).abrir({ autorizacao: cofre.abrir(c.segredo, dono), guardar: t => db.consulta('update contas_conectadas set segredo = $2 where id = $1', [id, cofre.fechar(t, dono)]) }); };
  const baixar = async resp => { const l = []; let n = 0; for await (const c of resp.body) { if ((n += c.length) > 30 * 1024 * 1024) { throw new Erro(413, 'Arquivo acima de 30 MB. Abra pelo e-mail ou pelo Drive.'); } l.push(c); } return Buffer.concat(l); };
  let relogio;
  return {
    estado: () => ({ microsoft: !!provedores.microsoft, google: !!provedores.google }),
    async conectar(nome, uid) {
      const p = provedor(nome), estado = sorteio(), verificador = sorteio(), navegador = sorteio();
      await db.consulta('delete from oauth_estados where expira_em < now()');
      await db.consulta("insert into oauth_estados values ($1, $2, $3, $4, $5, now() + interval '10 minutes')", [h(estado), uid, nome, cofre.fechar(verificador, 'oauth'), h(navegador)]);
      return { url: p.urlAutorizar({ estado, desafio: createHash('sha256').update(verificador).digest('base64url') }), navegador };
    },
    /** O estado vale uma vez, por 10 minutos, e só no navegador que iniciou a conexão. */
    async retorno(nome, busca, navegador) {
      const p = provedor(nome), e = (await db.consulta('delete from oauth_estados where estado_hash = $1 and provedor = $2 returning *, expira_em > now() as valido', [h(busca.get('state') || ''), nome])).rows[0];
      if (!e?.valido || !navegador || h(navegador) !== e.navegador_hash) throw new Erro(400, 'Conexão expirada. Tente de novo.');
      if (!busca.get('code')) throw new Erro(400, busca.get('error') === 'access_denied' ? 'negado' : 'recusado');
      if (!(await db.consulta('select 1 from usuarios u join perfil_permissoes k on k.perfil_id = u.perfil_id where u.id = $1 and u.ativo and k.permissao_id = $2', [e.usuario_id, 'integracoes.conectar'])).rows.length) throw new Erro(403, 'Sem permissão.');
      const t = await p.trocar(busca.get('code'), cofre.abrir(e.verificador, 'oauth')); if (!t.refresh_token) throw new Erro(400, 'O provedor não autorizou o acesso contínuo. Tente conectar de novo.');
      let guardado = t.refresh_token; const endereco = await p.abrir({ autorizacao: guardado, guardar: async x => { guardado = x; } }).endereco(), segredo = cofre.fechar(guardado, `${e.usuario_id}:${nome}`);
      const id = await db.transacao(async q => {
        await q("update contas_conectadas set status = 'desconectada', segredo = null where usuario_id = $1 and provedor = $2 and endereco <> $3", [e.usuario_id, nome, endereco]);
        return (await q("insert into contas_conectadas (usuario_id, provedor, endereco, segredo) values ($1, $2, $3, $4) on conflict (usuario_id, provedor, endereco) do update set segredo = excluded.segredo, status = 'ativa', erro = null, conectada_em = now(), travada_ate = null returning id", [e.usuario_id, nome, endereco, segredo])).rows[0].id;
      });
      await anotar(e.usuario_id, `${nomes[nome]}: conta conectada`, endereco); return id;
    },
    async desconectar(nome, uid) {
      const r = (await db.consulta("update contas_conectadas set status = 'desconectada', segredo = null, erro = null where usuario_id = $1 and provedor = $2 and status <> 'desconectada' returning endereco", [uid, nome])).rows[0]; if (!r) throw new Erro(404, 'Nenhuma conta conectada.');
      await anotar(uid, `${nomes[nome]}: conta desconectada`, r.endereco);
    },
    async sincronizar(nome, uid) {
      const c = (await db.consulta("select id, segredo from contas_conectadas where usuario_id = $1 and provedor = $2 and status <> 'desconectada'", [uid, nome])).rows[0]; if (!c?.segredo) throw new Erro(409, 'Conecte a conta antes de sincronizar.'); provedor(nome);
      const r = await sincronizarConta(deps, c.id, { origem: 'manual', prazoMs: 20e3 }); if (!r) throw new Erro(409, 'Já existe uma sincronização em andamento.'); if (r.erro) throw new Erro(502, r.erro); return { lidos: r.lidos, novos: r.novos, completa: r.completa };
    },
    async original(uid, id) { const e = (await db.comoUsuario(uid, q => q('select conta_id, mensagem_id from emails where id = $1', [id]))).rows[0]; if (!e) throw new Erro(404, 'E-mail não encontrado.'); return (await abrirConta(e.conta_id)).original(e.mensagem_id); },
    async anexo(uid, email, id) { const a = (await db.comoUsuario(uid, q => q('select a.anexo_id, a.nome, e.conta_id, e.mensagem_id from email_anexos a join emails e on e.id = a.email_id where a.id = $1 and e.id = $2', [id, email]))).rows[0]; if (!a) throw new Erro(404, 'Anexo não encontrado.'); return { nome: a.nome, conteudo: await baixar(await (await abrirConta(a.conta_id)).baixarAnexo(a.mensagem_id, a.anexo_id)) }; },
    async arquivo(uid, id) { const d = (await db.comoUsuario(uid, q => q('select conta_id, arquivo_id, nome, tipo from documentos where id = $1', [id]))).rows[0]; if (!d) throw new Erro(404, 'Documento não encontrado.'); return { nome: d.nome + (ehGoogle(d.tipo) ? '.pdf' : ''), conteudo: await baixar(await (await abrirConta(d.conta_id)).baixar(d.arquivo_id, d.tipo)) }; },
    /** Enquanto este servidor estiver no ar. Com ele desligado, quem sincroniza é a função agendada no Supabase, se instalada. */
    agendar() { if (!cfg.minutos || !Object.keys(provedores).length) return false; const roda = () => sincronizarTodas(deps).catch(e => console.error('sincronização automática', e.message)); relogio = setInterval(roda, Math.max(5, cfg.minutos) * 60e3); setTimeout(roda, 5e3).unref(); relogio.unref(); return true; },
    parar: () => clearInterval(relogio), deps,
  };
}
export { ErroProvedor };
