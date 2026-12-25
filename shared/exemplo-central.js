// E-mails, documentos e compras no cartão fictícios da demonstração. Passam pela mesma leitura usada com os de verdade.
import { somaDias, numero } from './regras.js';
import { cruzar, lerDocumento, lerEmail } from './leitura.js';
import { USUARIOS_DEMO } from './exemplo.js';

const PDF = 'application/pdf';
export function gerarCentral(d, hoje) {
  const op = s => d.operacoes.find(o => o.sigla === s), nota = (s, n) => d.notas.filter(x => x.operacao_id === op(s).id)[n];
  const em = (n, h) => somaDias(hoje, n) + 'T' + String(h).padStart(2, '0') + ':12:00.000Z', rs = v => 'R$ ' + numero(v);
  const ctx = { ops: d.operacoes, fornecedores: [...new Set(d.notas.map(n => n.fornecedor))] }, LOG = USUARIOS_DEMO[1], FIN = USUARIOS_DEMO[0];
  const f1 = nota('FLA', 0), f2 = nota('FLA', 1), f3 = nota('FLA', 2), s1 = nota('SAN', 0), s2 = nota('SAN', 1), g1 = nota('GRE', 0);
  const vas = d.adiantamentos.find(a => a.operacao_id === op('VAS').id), vasV = d.itens.filter(i => i.adiantamento_id === vas.id).reduce((t, i) => t + i.quantidade * i.valor_unitario, 0);
  // dias, hora, nome, e-mail, assunto, corpo, anexos
  const E = [
    [0, 13, 'Hotel Orla Sul', 'reservas@hotelorlasul.example', 'ANTECIPADO | BRA - VAS x CAM - Hospedagem (Hotel Orla Sul)', 'Boa tarde.\n\nPara garantir o bloqueio dos quartos, pedimos o pagamento antecipado de R$ 24.800,00 por PIX.\nPedido de compra SAP 4500018841.\n\nObrigado.', [['Proposta Hotel Orla Sul.pdf', 214000]]],
    [-1, 17, LOG.nome, LOG.email, 'Solicitação de adiantamento: viagem Vasco', `Segue a composição da viagem para o jogo contra o Vasco.\n\nACP 1204 – DELEGAÇÃO RIO DE JANEIRO – ${rs(vasV)}\n\nPeço a liberação até sexta-feira.`, []],
    [-2, 12, 'Cozinha Duas Praças', 'financeiro@duaspracas.example', 'Compra no cartão de crédito: jantar da delegação SAN x CAM', 'Confirmamos a compra no cartão de crédito Visa final 4821, no valor de R$ 1.517,40, referente ao jantar extra da delegação.', [['Cupom jantar delegacao.pdf', 88000]]],
    [-2, 19, 'Banco Aurora', 'avisos@bancoaurora.example', 'Comprovante de pagamento: adiantamento da viagem a Santos', `Pagamento efetuado por PIX.\nFavorecido: ${s1.fornecedor}\nValor: ${rs(s1.valor)}\nNF ${s1.numero}`, [[`Comprovante ${s1.fornecedor}.pdf`, 61000]]],
    [-5, 14, LOG.nome, LOG.email, 'Prestação de contas FLA x CAM: notas do adiantamento', `Seguem as notas da prestação de contas.\n\n${[f1, f2, f3].map(f => `${f.fornecedor} NF ${f.numero} ${rs(f.valor)}`).join('\n')}\nTOTAL ${rs(f1.valor + f2.valor + f3.valor)}`, [[`${f1.fornecedor} NF ${f1.numero}.pdf`, 148000], [`${f2.fornecedor} NF ${f2.numero}.pdf`, 139000]]],
    [-8, 16, FIN.nome, FIN.email, 'Saldo a devolver do adiantamento: PAL x CAM', 'Falta a devolução do saldo do adiantamento desta viagem. Pode enviar o comprovante da devolução quando fizer a transferência?', []],
    [-11, 11, 'Viação Serra Azul Fretamento', 'grupos@serraazul.example', 'Contrato de fretamento: condições para cartão ou adiantamento', 'Podemos receber por cartão ou com adiantamento de 50%. Qual forma prefere?', [['Minuta contrato.docx', 45000]]],
    [-15, 9, 'Clube de Pontos', 'novidades@news.pontos.example', 'Seu cartão vale o dobro nesta semana', 'Acumule pontos em dobro com o cartão. Para sair da lista, use descadastrar.', []],
    [-38, 15, 'Hotel Mirante do Porto', 'eventos@mirantedoporto.example', 'GRE x CAM - Hospedagem: confirmação do pagamento antecipado', `Recebemos o pagamento antecipado de ${rs(g1.valor)}. A nota fiscal ${g1.numero} segue em anexo.`, [[`Hotel Mirante NF ${g1.numero}.pdf`, 152000]]],
  ];
  const emails = E.map(([n, h, nome, mail, assunto, corpo, an], i) => {
    const anexos = an.map(([a, tamanho], k) => ({ id: i * 10 + k + 1, nome: a, tipo: a.endsWith('pdf') ? PDF : 'application/octet-stream', tamanho, notas: [], cnpj: null, valor: null, fornecedor: null }));
    const x = { remetente_nome: nome, remetente_email: mail, destinatarios: [{ nome: LOG.nome, email: LOG.email }], assunto, recebido_em: em(n, h), corpo };
    return { id: i + 1, ...x, link: null, ...lerEmail({ ...x, anexos }, ctx), status: 'novo', conferido_por: null, conferido_em: null, anexos };
  });
  for (const i of [4, 8]) Object.assign(emails[i], { status: 'conferido', categoria: ['prestacao', 'adiantamento'][i / 4 - 1], conferido_por: LOG.nome, conferido_em: em(-1, 18) });

  const D = [
    [`${f1.fornecedor} NF ${f1.numero} (${rs(f1.valor)}).pdf`, PDF, 148000, -5], [`${f3.fornecedor} NF ${f3.numero} (${rs(f3.valor)}).pdf`, PDF, 131000, -5],
    [`Comprovante PIX ${s1.fornecedor} NF ${s1.numero} (${rs(s1.valor)}).pdf`, PDF, 61000, -2], [`${s2.fornecedor} NF ${s2.numero}.pdf`, PDF, 117000, -2],
    ['Controle de adiantamentos da Logística.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 88400, -1],
    ['Fatura do cartão corporativo.pdf', PDF, 230000, -6], ['Prestação de contas CAM x BAH.pdf', PDF, 402000, -45], [`Cópia de NF ${f1.numero}.pdf`, PDF, 148000, -4],
  ];
  const documentos = D.map(([nome, tipo, tamanho, n], i) => {
    const x = { nome, tipo, tamanho, modificado_em: em(n, 14) }, feito = i === 6;
    return { id: i + 1, ...x, proprietario: LOG.nome, link: null, assinatura: i === 7 ? 'demo-1' : `demo-${i + 1}`, ...lerDocumento(x, ctx), status: feito ? 'conferido' : 'novo', conferido_por: feito ? LOG.nome : null, conferido_em: feito ? em(-1, 18) : null };
  });

  const vinculos = [], notas = d.notas.map(n => ({ ...n, notas: [n.numero], acps: [] }));
  const liga = (a, b, par) => { const c = cruzar(a, b); if (c.sugere) vinculos.push({ id: vinculos.length + 1, email_id: null, documento_id: null, nota_id: null, ...par, status: 'sugerido', pontos: c.pontos, motivos: c.motivos }); };
  for (const e of emails.filter(x => x.categoria !== 'outros')) { for (const x of documentos) liga(e, x, { email_id: e.id, documento_id: x.id }); for (const n of notas) liga(e, n, { email_id: e.id, nota_id: n.id }); }
  for (const x of documentos) for (const n of notas) liga(x, n, { documento_id: x.id, nota_id: n.id });

  const compra = (id, s, estabelecimento, valor, n, status, categoria) => ({ id, operacao_id: op(s).id, estabelecimento, portador: LOG.nome, final: '4821', categoria, data: somaDias(hoje, n), valor, documento: `AUT ${70310 + id * 41}`, status, motivo: null, criado_em: em(n, 15) });
  const cartoes = [compra(1, 'FLA', 'Restaurante Estação Central', 84260, -9, 'conferida', 'Alimentação'), compra(2, 'FLA', 'Farmácia Avenida Sul', 31890, -8, 'pendente', 'Saúde e fisioterapia'), compra(3, 'INT', 'Translado Rota Oeste', 126000, -16, 'conferida', 'Transporte terrestre')];
  return { emails, documentos, vinculos, cartoes };
}
