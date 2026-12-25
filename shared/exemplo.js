// Dados fictícios do modo demonstração. Datas relativas a hoje; fornecedores, valores e pessoas são inventados.
import { somaDias, dvCnpj } from './regras.js';
export const SENHA_DEMO = 'demo-galo';
export const USUARIOS_DEMO = [
  { id: 1, nome: 'Renata Prado', email: 'financeiro@demo.galo', perfil_id: 'financeiro' },
  { id: 2, nome: 'Caio Menezes', email: 'logistica@demo.galo', perfil_id: 'logistica' },
  { id: 3, nome: 'Administrador', email: 'admin@demo.galo', perfil_id: 'admin' },
];
// sigla, adversário, cidade, uf, estádio, competição, dias, status, delegação, base (R$)
const JOGOS = [
  ['BOT', 'Botafogo', 'Rio de Janeiro', 'RJ', 'Nilton Santos', 'Brasileirão', -64, 'conciliada', 44, 46200],
  ['BAH', 'Bahia', 'Salvador', 'BA', 'Arena Fonte Nova', 'Brasileirão', -52, 'conciliada', 46, 58900],
  ['GRE', 'Grêmio', 'Porto Alegre', 'RS', 'Arena do Grêmio', 'Copa do Brasil', -41, 'conciliada', 45, 63400],
  ['PAL', 'Palmeiras', 'São Paulo', 'SP', 'Allianz Parque', 'Brasileirão', -33, 'aprovada', 44, 51800],
  ['FOR', 'Fortaleza', 'Fortaleza', 'CE', 'Castelão', 'Brasileirão', -24, 'aprovada', 46, 71250],
  ['INT', 'Internacional', 'Porto Alegre', 'RS', 'Beira-Rio', 'Brasileirão', -17, 'devolvida', 45, 60700],
  ['FLA', 'Flamengo', 'Rio de Janeiro', 'RJ', 'Maracanã', 'Copa do Brasil', -9, 'enviada', 48, 54300],
  ['SAN', 'Santos', 'Santos', 'SP', 'Vila Belmiro', 'Brasileirão', -3, 'aberta', 44, 42600],
  ['VAS', 'Vasco', 'Rio de Janeiro', 'RJ', 'São Januário', 'Brasileirão', 6, 'aberta', 44, 47500],
  ['CAP', 'Athletico-PR', 'Curitiba', 'PR', 'Arena da Baixada', 'Brasileirão', 13, 'aberta', 45, 55400],
  ['CEA', 'Ceará', 'Fortaleza', 'CE', 'Castelão', 'Copa do Brasil', 24, 'aberta', 46, 0],
];
const FORN = [['Hotel Beira Norte', 1], ['Restaurante Estação Central', 2], ['Viação Serra Azul Fretamento', 3], ['Lavanderia Ponto Claro', 4], ['Farmácia Avenida Sul', 5], ['Hotel Mirante do Porto', 6], ['Cozinha Duas Praças', 7], ['Translado Rota Oeste', 8]]
  .map(([nome, n]) => { const b = `9900000${n}0001`; return { nome, cnpj: b + dvCnpj(b) }; });
const PARTES = [['Hospedagem', 'Hospedagem da delegação', .46, 0], ['Alimentação', 'Refeições em viagem', .22, 1], ['Transporte terrestre', 'Ônibus aeroporto, hotel e estádio', .17, 2], ['Material esportivo', 'Lavanderia e rouparia', .08, 3], ['Saúde e fisioterapia', 'Medicamentos e bandagens', .04, 4]];

export function gerarExemplo(hoje) {
  const d = { operacoes: [], adiantamentos: [], itens: [], notas: [], despesas: [], pagamentos: [], devolucoes: [], historico: [] };
  const dia = n => somaDias(hoje, n), ts = (n, h = 14) => `${dia(n)}T${String(h).padStart(2, '0')}:20:00.000Z`;
  const novo = (t, o) => { o = { id: d[t].length + 1, ...o }; d[t].push(o); return o; };
  const log = (op, usuario, acao, detalhe, n, h) => novo('historico', { operacao_id: op, usuario, acao, detalhe, em: ts(Math.min(n, 0), h) });
  const FIN = USUARIOS_DEMO[0].nome, LOG = USUARIOS_DEMO[1].nome;
  JOGOS.forEach(([sigla, adversario, cidade, uf, estadio, competicao, q, status, delegacao, base], k) => {
    const feito = ['conciliada', 'aprovada'].includes(status), foi = q < 0;
    const op = novo('operacoes', { adversario, sigla, competicao, data_jogo: dia(q), cidade, uf, estadio, saida: dia(q - 1), retorno: dia(q + 1), delegacao, centro_custo: 'Futebol profissional', observacao: '', status, parecer: null,
      motivo: status === 'devolvida' ? 'A nota do transporte está com valor diferente do contrato. Corrigir e reenviar.' : null,
      enviada_em: foi && status !== 'aberta' ? ts(q + 4) : null, aprovada_em: feito ? ts(q + 7) : null, conciliada_em: status === 'conciliada' ? ts(q + 10) : null, criado_em: ts(Math.min(q - 12, -1)) });
    log(op.id, LOG, 'Operação: inclusão', op.sigla ? `CAM x ${sigla}` : '', q - 12, 12);
    if (!base) return;
    const stAd = sigla === 'CAP' ? 'solicitado' : 'liberado';
    const ad = novo('adiantamentos', { operacao_id: op.id, descricao: `Despesas da delegação em ${cidade}`, responsavel: LOG, status: stAd, motivo: null, documento: stAd === 'liberado' ? `TED ${48210 + k * 37}` : null, liberado_em: stAd === 'liberado' ? dia(Math.min(q - 4, -1)) : null, solicitado_em: ts(Math.min(q - 8, -1)), criado_em: ts(Math.min(q - 9, -1)) });
    log(op.id, LOG, 'Adiantamento solicitado', ad.descricao, q - 8, 13); if (stAd === 'liberado') log(op.id, FIN, 'Adiantamento liberado', ad.descricao, q - 4, 15);
    PARTES.forEach(([categoria, descricao, f]) => { const quantidade = categoria === 'Hospedagem' ? delegacao : categoria === 'Alimentação' ? delegacao * 3 : 1;
      novo('itens', { adiantamento_id: ad.id, categoria, descricao, quantidade, valor_unitario: Math.round(base * f * 1.02 / quantidade) * 100 }); });
    if (!foi) return;
    const adiantado = d.itens.filter(i => i.adiantamento_id === ad.id).reduce((t, i) => t + i.quantidade * i.valor_unitario, 0);
    let gasto = 0;
    PARTES.forEach(([categoria, descricao, f, j], n) => {
      if (sigla === 'SAN' && n > 2) return;
      const valor = Math.round(base * f * (.9 + ((k * 7 + n * 5) % 9) / 80) * 100) + ((k * 13 + n * 29) % 90);
      const forn = FORN[(k % 2 && j < 3) ? [5, 6, 7][j] : j];
      const stN = feito ? 'conferida' : status === 'devolvida' ? (n === 2 ? 'rejeitada' : 'conferida') : sigla === 'FLA' && n < 2 ? 'conferida' : 'pendente';
      const erro = sigla === 'FLA' && n === 2 ? 18000 : 0;
      const nota = novo('notas', { operacao_id: op.id, numero: String(20418 + k * 311 + n * 17), fornecedor: forn.nome, cnpj: forn.cnpj, emissao: dia(q + (n % 2)), valor: valor + erro, status: stN, motivo: stN === 'rejeitada' ? 'Valor diferente do contrato de fretamento.' : null, conferida_em: stN === 'pendente' ? null : ts(Math.min(q + 6, 0)), conferida_por: stN === 'pendente' ? null : FIN, criado_em: ts(Math.min(q + 2, 0)), anexo: null });
      novo('despesas', { operacao_id: op.id, nota_id: nota.id, categoria, descricao, data: dia(q + (n % 2)), valor, justificativa: '', criado_em: ts(Math.min(q + 2, 0)) });
      novo('pagamentos', { operacao_id: op.id, favorecido: forn.nome, forma: n === 4 ? 'Cartão' : 'PIX', data: dia(q + (n % 2)), valor, documento: `E${90344 + k * 101 + n}`, criado_em: ts(Math.min(q + 2, 0)) });
      gasto += valor;
    });
    if (sigla !== 'SAN') {
      const valor = 18600 + k * 1450;
      novo('despesas', { operacao_id: op.id, nota_id: null, categoria: 'Outros', descricao: 'Táxi para retirada de credenciais', data: dia(q), valor, justificativa: 'Corrida sem nota, recibo arquivado', criado_em: ts(Math.min(q + 2, 0)) });
      novo('pagamentos', { operacao_id: op.id, favorecido: 'Táxi', forma: 'Dinheiro', data: dia(q), valor, documento: '', criado_em: ts(Math.min(q + 2, 0)) });
      gasto += valor; log(op.id, LOG, 'Prestação enviada ao Financeiro', '', q + 4, 16);
    }
    if (feito) {
      const ok = sigla !== 'PAL';
      novo('devolucoes', { operacao_id: op.id, forma: 'PIX', data: dia(q + 6), valor: adiantado - gasto, documento: `E${77120 + k * 9}`, status: ok ? 'confirmada' : 'registrada', motivo: null, criado_em: ts(q + 6) });
      log(op.id, FIN, 'Prestação aprovada', '', q + 7, 14); if (ok) log(op.id, FIN, 'Devolução confirmada', '', q + 8, 15);
    }
    if (status === 'conciliada') log(op.id, FIN, 'Prestação conciliada', 'Saldo zerado', q + 10, 17);
    if (status === 'devolvida') { log(op.id, FIN, 'Nota fiscal rejeitada', 'Valor diferente do contrato de fretamento.', q + 6, 13); log(op.id, FIN, 'Prestação devolvida para ajuste', op.motivo, q + 6, 14); }
  });
  return d;
}
