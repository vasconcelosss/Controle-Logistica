// Preenche a central com dados fictícios no modo demonstração. Não há conta real ligada.
import { gerarExemplo } from '../../shared/exemplo.js';
import { gerarCentral } from '../../shared/exemplo-central.js';

export async function semearCentral(db) {
  const hoje = new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' }), c = gerarCentral(gerarExemplo(hoje), hoje);
  await db.transacao(async q => {
    const por = async (t, o) => { const k = Object.keys(o); await q(`insert into ${t} (${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(o)); };
    const contas = {};
    for (const p of ['microsoft', 'google']) contas[p] = (await q("insert into contas_conectadas (usuario_id, provedor, endereco, historico_fim, ultima_sincronizacao) values (2, $1, 'logistica@demo.galo', true, now()) returning id", [p])).rows[0].id;
    for (const { anexos, destinatarios, ...e } of c.emails) {
      await por('emails', { ...e, destinatarios: JSON.stringify(destinatarios), conta_id: contas.microsoft, mensagem_id: `demo-${e.id}`, internet_id: `demo-${e.id}` });
      for (const a of anexos) await por('email_anexos', { ...a, email_id: e.id, anexo_id: `demo-${a.id}`, lido: true });
    }
    for (const x of c.documentos) await por('documentos', { ...x, conta_id: contas.google, arquivo_id: `demo-${x.id}`, lido: true });
    for (const v of c.vinculos) await por('vinculos', v);
    const antes = (await q('select coalesce(max(id), 0) as n from historico')).rows[0].n;
    for (const x of c.cartoes) await por('cartao_lancamentos', x);
    await q('delete from historico where id > $1', [antes]); // o histórico da demonstração já vem pronto
    for (const t of ['emails', 'email_anexos', 'documentos', 'vinculos', 'cartao_lancamentos']) await q(`select setval(pg_get_serial_sequence('${t}', 'id'), (select coalesce(max(id), 1) from ${t}))`);
  });
}
