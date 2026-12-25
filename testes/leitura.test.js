import test from 'node:test';
import assert from 'node:assert/strict';
import { acharPalavras, cruzar, lerDocumento, lerEmail } from '../shared/leitura.js';
const ops = [{ id: 1, sigla: 'FLA', adversario: 'Flamengo', competicao: 'Brasileirão', centro_custo: 'Futebol profissional', data_jogo: '2026-03-10' }, { id: 2, sigla: 'BAH', adversario: 'Bahia', competicao: 'Brasileirão', centro_custo: 'Futebol profissional', data_jogo: '2026-05-10' }], ctx = { ops, fornecedores: ['Hotel Beira Norte'], cnpjsProprios: [] };
const ler = (assunto, corpo = '', anexos = [], extra = {}) => lerEmail({ assunto, corpo, anexos: anexos.map(nome => ({ nome })), remetente_nome: '', remetente_email: 'a@b.example', recebido_em: '2026-03-08T12:00:00Z', ...extra }, ctx);
test('palavras: maiúsculas, acentos e palavra inteira', () => {
  for (const t of ['ANTECIPADO', 'Adiantamento', 'adiantamentos', 'CARTÃO DE CRÉDITO', 'cartao de credito', 'Cartão', 'cartao']) assert.ok(acharPalavras(t, '').length && acharPalavras('', `texto ${t}, fim`).length, t);
  for (const t of ['descartar', 'encartão', 'reunião', '']) assert.equal(acharPalavras(t, '').length, 0, t);
});
test('categorias, e dúvida vai para conferência', () => {
  assert.equal(ler('Solicitação de adiantamento').categoria, 'adiantamento'); assert.equal(ler('Compra no cartão de crédito final 1234').categoria, 'cartao');
  assert.equal(ler('Prestação de contas do adiantamento').categoria, 'prestacao'); assert.equal(ler('Comprovante de pagamento do adiantamento').categoria, 'comprovante');
  assert.equal(ler('Saldo a devolver do adiantamento').categoria, 'devolucao'); assert.equal(ler('Pode ser cartão ou adiantamento?').categoria, 'revisar');
});
test('dados do e-mail', () => {
  const e = ler('ANTECIPADO | BRA - FLA x CAM - Hospedagem (Hotel)', 'Hotel Beira Norte\nPedido de compra SAP 4500012345\nACP 686\nValor R$ 12.345,67 por PIX');
  assert.equal(e.operacao_id, 1); assert.equal(e.fornecedor, 'Hotel Beira Norte'); assert.equal(e.valor, 1234567); assert.equal(e.pedido_sap, '4500012345'); assert.deepEqual(e.acps, ['686']); assert.equal(e.forma, 'PIX');
});
test('sem certeza, não inventa', () => { const e = ler('Adiantamento', 'Podemos conversar amanhã?'); for (const k of ['fornecedor', 'valor', 'pedido_sap', 'operacao_id', 'cnpj']) assert.equal(e[k], null, k); });
test('número da nota em formatos diferentes de PDF', () => {
  for (const texto of ['DANFE - Nota Fiscal NF 7781 VALOR TOTAL DA NOTA R$ 1.234,56', 'DANFE\nDocumento Auxiliar da Nota Fiscal Eletrônica\nNº. 000.007.781\nVALOR TOTAL DA NOTA\n1.234,56', 'NOTA FISCAL DE SERVIÇOS ELETRÔNICA - NFS-e\nNúmero da Nota\n00007781\nValor Líquido da Nota R$ 1.234,56', 'Nota Fiscal Eletrônica\nNúmero: 2026/7781\nVALOR TOTAL R$ 1.234,56']) {
    const d = lerDocumento({ nome: 'documento.pdf', tipo: 'application/pdf', texto, modificado_em: '2026-03-08T12:00:00Z' }, ctx); assert.equal(d.categoria, 'nota'); assert.deepEqual(d.notas, ['7781']); assert.equal(d.valor, 123456);
  }
});
test('cruzamento exige mais de um sinal', () => {
  const a = { notas: ['10'], valor: 100, fornecedor: 'Hotel X', acps: [], cnpj: null, operacao_id: 1 };
  assert.equal(cruzar(a, { ...a }).sugere, true); assert.equal(cruzar(a, { ...a, notas: ['11'], valor: 1, fornecedor: 'Outro' }).sugere, false); assert.equal(cruzar({ ...a, operacao_id: null }, { notas: [], acps: [], valor: 100, fornecedor: null, cnpj: null, operacao_id: null }).sugere, false);
});
