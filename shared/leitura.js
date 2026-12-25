// Leitura de e-mails e documentos: palavras-chave, dados extraídos, classificação e cruzamento.
// São regras fixas e explicáveis. O resultado é sempre sugestão: nada aqui grava lançamento financeiro.
import { cnpjValido, difDias, limparCnpj, centavos } from './regras.js';

export const PALAVRAS = ['Antecipado', 'Adiantamento', 'Adiantamentos', 'Cartão de crédito', 'Cartao de credito', 'Cartão', 'Cartao'];
export const CATEGORIAS_EMAIL = [['adiantamento', 'Adiantamento'], ['cartao', 'Cartão de crédito'], ['prestacao', 'Prestação de contas'], ['comprovante', 'Comprovante de pagamento'], ['devolucao', 'Devolução'], ['outros', 'Outros assuntos'], ['revisar', 'Revisão manual']];
export const CATEGORIAS_DOC = [['nota', 'Nota fiscal'], ['comprovante', 'Comprovante de pagamento'], ['planilha', 'Planilha'], ['adiantamento', 'Adiantamento'], ['cartao', 'Cartão de crédito'], ['prestacao', 'Prestação de contas'], ['outros', 'Outros documentos'], ['revisar', 'Revisão manual']];

/** Sem acento, em minúsculas e com espaços simples: "Cartão  de CRÉDITO" → "cartao de credito". */
export const norm = t => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\s\u00a0]+/g, ' ').trim();
const RAIZES = [...new Set(PALAVRAS.map(norm))].map(p => [p, new RegExp(`(?<![a-z0-9])${p}`)]);
export const acharPalavras = (...textos) => { const t = textos.map(norm).join(' \n '); return RAIZES.filter(([, r]) => r.test(t)).map(([p]) => p); };

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const textoDeHtml = h => String(h || '').replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '').replace(/<(br|\/p|\/div|\/tr|\/td|\/th|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => { if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m; const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; });
/** Separa a mensagem nova das respostas citadas abaixo dela. */
export function partes(corpo) {
  const m = /^[ \t>*]*(?:(?:De|From):\s.{2,200}\r?\n(?:.*\r?\n){0,3}?[ \t>*]*(?:Enviad[ao](?: em)?|Sent|Data|Date):|-{3,}\s*(?:Mensagem original|Original Message|Forwarded message)|Em .{8,80} escreveu:)/im.exec(corpo || '');
  return m ? [corpo.slice(0, m.index), corpo.slice(m.index)] : [corpo || '', ''];
}

const unicos = l => [...new Set(l)], VALOR = String.raw`R\$\s*(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})(?!\d)`;
const valores = t => [...t.matchAll(new RegExp(VALOR, 'g'))].map(m => centavos(m[1])).filter(Boolean);
/** "ACP 101 – FORNECEDOR – R$ 1.000,00" é como a Logística identifica cada adiantamento. */
const acps = t => [...t.matchAll(new RegExp(String.raw`\bACP\s*(?:n[º°o.]*\s*)?(\d{2,7})\s*[–—-]\s*([^\n–—]{2,80}?)\s*[–—-]\s*${VALOR}`, 'gi'))].map(m => ({ numero: m[1], fornecedor: m[2].trim(), valor: centavos(m[3]) }));
const notas = t => unicos([...t.matchAll(/\b(?:NFS-?e?|NF-?e?|DANFE|RPS|CT-?e|nota(?:s)? fisca(?:l|is))\b[\s:]*(?:n[º°o.]*[\s:]*)?(\d{2,9})(?![\d.,/]*\d)/gi)].map(m => m[1].replace(/^0+(?=\d)/, '')));
function valorPrincipal(t, lista) {
  const v = valores(t); if (lista.length) return { valor: unicos(lista.map(a => a.numero)).reduce((s, n) => s + lista.find(a => a.numero === n).valor, 0), certo: true };
  if (!v.length) return { valor: null, certo: false };
  if (unicos(v).length === 1) return { valor: v[0], certo: true };
  const rot = [...t.matchAll(new RegExp(String.raw`\btotal\b[^\n$]{0,60}?\s*${VALOR}`, 'gi'))].at(-1); if (rot) return { valor: centavos(rot[1]), certo: true };
  const soma = v.reduce((a, b) => a + b, 0), tot = v.length > 2 && v.find(x => x * 2 === soma); if (tot) return { valor: tot, certo: true };
  return { valor: Math.max(...v), certo: false };
}
function pedidoSap(t) {
  return /\bdoc(?:umento)?\.?\s*(?:n[º°o.]*\s*)?SAP\s*(?:n[º°o.]*)?[\s:#]*(\d{4,12})/i.exec(t)?.[1] || /\bpedido(?:s)?(?:\s+de\s+compras?)?(?:\s+(?:no\s+)?SAP)?\s*(?:de\s+)?(?:n[º°o.]*)?[\s:#]*(\d{4,12})(?![.,]\d)/i.exec(t)?.[1] || /\bSAP\s*(?:n[º°o.]*)?[\s:#]*(\d{5,12})/i.exec(t)?.[1] || null;
}
function formas(t) {
  const n = norm(t), f = []; if (/\bpix\b/.test(n)) f.push('PIX'); if (/\bted\b|transferencia bancaria/.test(n)) f.push('TED'); if (/\bcartao\b/.test(n)) f.push('Cartão'); if (/\bboleto\b/.test(n)) f.push('Boleto'); if (/\b(em dinheiro|especie)\b/.test(n)) f.push('Dinheiro'); return f;
}
const trecho = (t, r) => { const l = t.split(/\r?\n/).map(x => x.trim()).filter(Boolean), i = l.findIndex(x => r.test(norm(x))); return i < 0 ? '' : l[i].slice(0, 280); };
const cnpjs = (t, proprios) => unicos([...t.matchAll(/(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d)/g)].map(m => limparCnpj(m[0]))).filter(c => cnpjValido(c) && !proprios.includes(c));
const limparNome = s => s.replace(/^[\s:•*-]+|[\s.;,)-]+$/g, '').replace(/\s+/g, ' ').slice(0, 160);
const NAO_NOME = /^(?:c[óo]pia|confirma|pagamento|proposta|extras?\b|or[çc]amento|comprovante|nota)/i;
function acharFornecedor({ assunto, texto, remetente = '', lista, conhecidos, anexos }) {
  if (lista.length) return limparNome(lista[0].fornecedor);
  const n = norm(`${assunto}\n${texto}\n${remetente}`), c = conhecidos.filter(k => norm(k).length > 4 && n.includes(norm(k))); if (c.length) return c.length === 1 ? c[0] : null; // vários fornecedores: quem escolhe é a pessoa
  const m = /\b(?:fornecedor|favorecid[oa]|benefici[áa]ri[oa]|contratad[oa]|raz[ãa]o social)\s*:\s*([^\n]{3,120})/i.exec(texto) || /\bHospedagem(?:\s+e\s+Refei[çc][õo]es)?\s*(?::|\()\s*([^\n)|]{3,100})/i.exec(assunto) || /[–—-]\s*([^\n–—-]{3,80}\s(?:S\.?\/?A\.?|LTDA\.?|EIRELI|ME))\b/i.exec(assunto);
  if (m && !NAO_NOME.test(m[1].trim())) return limparNome(m[1]);
  for (const a of anexos) { const k = /^(.{3,80}?)[\s_-]+(?:NFS?-?e?|DANFE|RPS|CT-?e)\b/i.exec(a.nome) || /\b(?:NFS?-?e?|DANFE)[\s_-]*\d+[\s_-]+([^\d(]{3,80}?)(?:\s*\(|\.\w+$)/i.exec(a.nome); if (k && !NAO_NOME.test(k[1])) return limparNome(k[1].replace(/_/g, ' ')); }
  return null;
}

/** Acha o jogo citado ("BAH x CAM", nome do adversário ou competição) entre os cadastrados. */
export function acharJogo(texto, quando, ops) {
  const m = [...texto.matchAll(/\b([A-Z]{3})\s*[xX×]\s*([A-Z]{3})\b/g)].map(x => [x[1], x[2]]).find(x => x.includes('CAM')), n = norm(texto), base = /\bsub[- ]?\d{2}\b|\bfeminin[oa]\b/.exec(n)?.[0];
  const ano = /\b(?:brasileiro|bra|mineiro|copa do brasil|cdb|libertadores|sul-americana)\.(\d{2})\b/.exec(n)?.[1], citado = m ? `${m[0]} x ${m[1]}` : null;
  let c = ops.filter(o => !base || norm(`${o.competicao} ${o.centro_custo}`).includes(base)).filter(o => !ano || o.data_jogo.slice(2, 4) === ano);
  const sigla = m && (m[0] === 'CAM' ? m[1] : m[0]);
  if (sigla) c = c.filter(o => o.sigla === sigla);
  else {
    const viagem = /viagem|jogo|partida|delegacao|hospedagem/.test(n), porNome = c.filter(o => new RegExp(`(?<![a-z])${norm(o.adversario).replace(/[^a-z0-9 ]/g, '.')}(?![a-z])`).test(n)), porComp = viagem ? c.filter(o => norm(o.competicao).length > 5 && n.includes(norm(o.competicao))) : [];
    // um nome de cidade ou clube solto pode ser coincidência: só vale com contexto de viagem
    c = viagem && porNome.length ? porNome : porComp;
  }
  const d = o => { const k = difDias(quando, o.data_jogo); return k >= 0 ? k : -k * 1.2; };
  c = c.filter(o => d(o) <= 240).sort((a, b) => d(a) - d(b));
  if (!c.length) return { operacao_id: null, citado: citado && (base ? `${citado}, ${base}` : citado) };
  const certo = !!sigla && (c.length === 1 || d(c[1]) - d(c[0]) > 45);
  return { operacao_id: certo || c.length === 1 ? c[0].id : null, citado: citado || `CAM x ${c[0].sigla}` };
}

const PESOS = {
  adiantamento: [[/adiantamento|antecipad|\bacp\b/, 3], [/solicita\w* (?:de |o |um )?adiantamento|pagamento antecipado/, 2]],
  cartao: [[/\bcartao\b/, 3], [/cartao (?:de credito|corporativo|master|visa|elo)|fatura do cartao/, 2]],
  prestacao: [[/prestac(?:ao|oes) de contas/, 5], [/valores em aberto/, 6], [/conciliac|pendencias? d[eo]s? adiantamento|acerto de contas/, 4]],
  comprovante: [[/comprovante/, 4], [/comprovante d[eo]s? (?:pagamento|transferencia|adiantamento|pix|ted|deposito)/, 3], [/pagamento (?:realizado|efetuado|confirmado|reconhecido)|reconheceu o pagamento|segue o pagamento/, 4]],
  devolucao: [[/devoluc(?:ao|oes)|estorno|reembolso|restituic/, 4], [/devolv(?:er|ido|emos)/, 3], [/saldo a devolver/, 3]],
};
const PROPAGANDA = /descadastr|unsubscribe|cancelar (?:a )?inscricao|nao deseja (?:mais )?receber|acumule pontos|garante pontos|aproveite (?:a |nossa )?oferta/;
export function classificar({ assunto, novo, remetente = '' }) {
  const a = norm(assunto), t = norm(novo), massa = /(?:news|emkt|marketing|mkt|promo|relacionamento)[^@]*@|@[^@]*(?:news|emkt|mkt)/.test(remetente.toLowerCase());
  if (massa || PROPAGANDA.test(t)) return { categoria: 'outros', certeza: 80 };
  const p = Object.entries(PESOS).map(([k, l]) => [k, l.reduce((s, [r, v]) => s + (r.test(a) ? v * 2 : 0) + (r.test(t) ? v : 0), 0)]).sort((x, y) => y[1] - x[1]), [[c, x], [, y]] = p;
  // abaixo disso, ou com duas categorias quase empatadas, quem decide é uma pessoa
  if (x < 4 || x - y < 3) return { categoria: 'revisar', certeza: Math.min(45, x * 5) };
  return { categoria: c, certeza: Math.min(97, 50 + x * 2 + (x - y) * 2) };
}

/** ctx: { ops, fornecedores, cnpjsProprios }. e: { assunto, corpo, remetente_email, recebido_em, anexos } */
export function lerEmail(e, { ops = [], fornecedores = [], cnpjsProprios = [] } = {}) {
  const [novo, citado] = partes(e.corpo), topo = `${e.assunto}\n${novo}`, tudo = `${e.assunto}\n${e.corpo}`, anexos = e.anexos || [], nomes = anexos.map(a => a.nome.replace(/_/g, ' ')).join('\n');
  const lista = acps(topo), v = valorPrincipal(topo, lista), jogo = acharJogo(topo, e.recebido_em.slice(0, 10), ops), jogo2 = jogo.operacao_id || jogo.citado ? jogo : acharJogo(citado, e.recebido_em.slice(0, 10), ops);
  const cart = /\bcartao\b/, adi = /adiantamento|antecipad|\bacp\b/, f = formas(topo), final = /\bfinal\s*:?\s*(\d{4})\b/i.exec(topo)?.[1], bandeira = /\b(master(?:card)?|visa|elo|amex|american express)\b/i.exec(topo)?.[1];
  return {
    palavras: acharPalavras(e.assunto, e.corpo), ...classificar({ assunto: e.assunto, novo, remetente: e.remetente_email }),
    fornecedor: acharFornecedor({ assunto: e.assunto, texto: novo, remetente: e.remetente_nome, lista, conhecidos: fornecedores, anexos }), valor: v.valor, valor_certo: v.certo,
    pedido_sap: pedidoSap(topo) || pedidoSap(tudo), acps: unicos([...lista.map(a => a.numero), ...[...topo.matchAll(/\bACP\s*(?:n[º°o.]*\s*)?(\d{2,7})\b/gi)].map(m => m[1])]),
    notas: unicos([...notas(topo), ...notas(nomes)]).slice(0, 40), cnpj: cnpjs(topo, cnpjsProprios)[0] || null, forma: f.join(' ou ') || null,
    info_adiantamento: trecho(topo, adi) || trecho(tudo, adi), info_cartao: [trecho(topo, cart) || trecho(tudo, cart), final && `final ${final}`, bandeira && cart.test(norm(topo)) && bandeira].filter(Boolean).join(', '),
    final_cartao: final || null, operacao_id: jogo2.operacao_id, jogo_citado: jogo2.citado,
  };
}

const DESPESA = [['Hospedagem', /hote(?:l|is|laria)|hosped|resort|pousada/], ['Alimentação', /restaurante|refeic|aliment|lanche|buffet/], ['Transporte terrestre', /onibus|fretamento|translado|transfer|van\b/], ['Passagens', /passage(?:m|ns)|aere[ao]|linhas aereas|\bcte\b/], ['Material esportivo', /material esportivo|uniforme/], ['Saúde e fisioterapia', /farmacia|fisioterap|medic/], ['Taxas e credenciamento', /credenciamento|\btaxas?\b/]];
/** d: { nome, tipo (MIME), texto?, modificado_em } */
export function lerDocumento(d, { ops = [], fornecedores = [], cnpjsProprios = [] } = {}) {
  const nome = d.nome.replace(/\.\w{2,5}$/, '').replace(/_/g, ' '), texto = d.texto || '', n = norm(nome), tudo = `${nome}\n${texto}`, t = norm(texto.slice(0, 6000)), folha = /spreadsheet|excel|csv/.test(d.tipo) || /\.(xlsx?|csv|ods)$/i.test(d.nome);
  const nota = /\b(nfs?-?e?|danfe|nota fiscal|notas fiscais|ct-?e|rps)\b/, regras = [['comprovante', /comprovante|recibo|\bpgto\b|pagamento efetuado/], ['nota', nota], ['prestacao', /prestacao de contas|conciliac/], ['cartao', /\bcartao\b|fatura/], ['adiantamento', /adiantamento|antecipad|\bacp\b/]];
  const cat = regras.find(([, r]) => r.test(n))?.[0], noTexto = /comprovante de (?:pagamento|transferencia|pix|ted)/.test(t) ? 'comprovante' : /danfe|nota fiscal (?:de servico|eletronica)|nfs-?e/.test(t) ? 'nota' : /prestacao de contas/.test(t) ? 'prestacao' : null;
  const v = valorPrincipal(nome, []), v2 = v.valor ? v : (() => { const m = /\b(?:valor\s+(?:total|l[íi]quido|do\s+documento|da\s+nota|pago)|total\s+(?:da\s+nota|geral))[^\n\d]{0,60}\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(texto); return m ? { valor: centavos(m[1]), certo: true } : valorPrincipal(texto, []); })();
  const nums = notas(nome), numT = /\b(?:n[úu]mero da (?:NFS-?e|nota)|nota fiscal n[º°o.]*|DANFE[\s\S]{0,80}?N[º°o.]+)[\s:]*(\d{1,3}(?:\.\d{3})+|\d{2,15})/i.exec(texto)?.[1]?.replace(/\D/g, '').replace(/^0+/, '') || (noTexto === 'nota' ? notas(texto.slice(0, 1500))[0] || /\bn[úu]mero\s*:?\s*(?:20\d\d\/)?0*(\d{1,12})\b(?!\/)/i.exec(texto.slice(0, 1500))?.[1] : null), jogo = acharJogo(tudo.slice(0, 4000), d.modificado_em.slice(0, 10), ops), pa = /^(.{3,80}?)[\s-]+(?:NFS?-?e?|DANFE|RPS|CT-?e)\b/i.exec(nome) || /\b(?:NFS?-?e?|DANFE)[\s-]*\d+[\s-]+([^\d(]{3,80}?)(?:\s*\(|$)/i.exec(nome);
  const conhecido = fornecedores.filter(k => norm(k).length > 4 && norm(tudo).includes(norm(k))).sort((a, b) => b.length - a.length)[0];
  return { categoria: cat || (folha ? 'planilha' : noTexto || 'revisar'), certeza: cat ? 85 : folha ? 75 : noTexto ? 65 : 20, planilha: folha, despesa: DESPESA.find(([, r]) => r.test(n))?.[0] || DESPESA.find(([, r]) => r.test(t))?.[0] || null,
    fornecedor: conhecido || (pa && !NAO_NOME.test(pa[1]) && limparNome(pa[1])) || null, valor: v2.valor, notas: unicos([...nums, ...(nums.length || !numT ? [] : [numT])]).slice(0, 20), cnpj: cnpjs(tudo, cnpjsProprios)[0] || null, acps: unicos([...nome.matchAll(/\bACP\s*(\d{2,7})\b/gi)].map(m => m[1])), operacao_id: jogo.operacao_id, jogo_citado: jogo.citado };
}

const GENERICAS = new Set('hotel hoteis hotelaria restaurante ltda eireli comercio servicos administracao linhas aereas transportes turismo grupo brasil'.split(' '));
const nomes = s => norm(s).split(/[^a-z0-9]+/).filter(x => x.length > 3 && !GENERICAS.has(x));
export function mesmoFornecedor(a, b) { if (!a || !b) return false; if (norm(a) === norm(b)) return true; const x = nomes(a), y = new Set(nomes(b)); return x.length > 0 && y.size > 0 && x.filter(k => y.has(k)).length / Math.min(x.length, y.size) >= .6; }
/** Compara dois registros lidos e devolve pontos e motivos. Só vira sugestão com 50 pontos ou mais e dois motivos. */
export function cruzar(a, b) {
  const comum = k => (a[k] || []).filter(x => (b[k] || []).includes(x)), m = [], n = comum('notas'), c = comum('acps'); let p = 0;
  if (n.length) { p += 40; m.push(`nota ${n.slice(0, 3).join(', ')}`); } if (c.length) { p += 45; m.push(`ACP ${c.slice(0, 3).join(', ')}`); }
  if (a.cnpj && a.cnpj === b.cnpj) { p += 30; m.push('mesmo CNPJ'); } if (a.valor && a.valor === b.valor) { p += 35; m.push('mesmo valor'); }
  if (mesmoFornecedor(a.fornecedor, b.fornecedor)) { p += 20; m.push('mesmo fornecedor'); } if (a.operacao_id && a.operacao_id === b.operacao_id) { p += 15; m.push('mesmo jogo'); }
  // CNPJs válidos e diferentes indicam fornecedores distintos, mesmo com número de nota igual
  if (a.cnpj && b.cnpj && a.cnpj !== b.cnpj) p -= 40;
  return { pontos: Math.max(0, Math.min(99, p)), motivos: m, sugere: p >= 50 && m.length >= 2 };
}
