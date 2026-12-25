import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Buffer as Buffer$1 } from "node:buffer";
// server/integracoes/cofre.js
function criarCofre(chave) {
	const k = Buffer$1.from(String(chave || ""), "base64");
	if (k.length !== 32) throw new Error("CHAVE_INTEGRACOES precisa ter 32 bytes em base64. Gere com: npm run chave");
	return {
		fechar(t, dono) {
			const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", k, iv);
			c.setAAD(Buffer$1.from(dono));
			const d = Buffer$1.concat([c.update(t, "utf8"), c.final()]);
			return [
				"v1",
				iv,
				c.getAuthTag(),
				d
			].map((x) => typeof x === "string" ? x : x.toString("base64")).join(".");
		},
		abrir(t, dono) {
			const [, iv, tag, d] = t.split(".").map((x, i) => i ? Buffer$1.from(x, "base64") : x), c = createDecipheriv("aes-256-gcm", k, iv);
			c.setAAD(Buffer$1.from(dono));
			c.setAuthTag(tag);
			return Buffer$1.concat([c.update(d), c.final()]).toString("utf8");
		}
	};
}
[
	[
		"ambiente.financeiro",
		"Ambientes",
		"Entrar no ambiente Financeiro",
		["financeiro"]
	],
	[
		"ambiente.logistica",
		"Ambientes",
		"Entrar no ambiente Logística",
		["logistica"]
	],
	[
		"operacoes.ver",
		"Consulta",
		"Ver jogos, viagens e movimentos",
		["financeiro", "logistica"]
	],
	[
		"relatorios.ver",
		"Consulta",
		"Ver e exportar relatórios",
		["financeiro"]
	],
	[
		"operacoes.editar",
		"Cadastro",
		"Cadastrar jogos e viagens",
		["logistica"]
	],
	[
		"adiantamentos.compor",
		"Cadastro",
		"Compor e solicitar adiantamentos",
		["logistica"]
	],
	[
		"notas.cadastrar",
		"Cadastro",
		"Cadastrar notas fiscais",
		["logistica"]
	],
	[
		"despesas.lancar",
		"Cadastro",
		"Lançar despesas",
		["logistica"]
	],
	[
		"pagamentos.registrar",
		"Cadastro",
		"Registrar pagamentos",
		["logistica"]
	],
	[
		"devolucoes.registrar",
		"Cadastro",
		"Registrar devoluções",
		["logistica"]
	],
	[
		"prestacoes.enviar",
		"Cadastro",
		"Enviar prestação de contas",
		["logistica"]
	],
	[
		"adiantamentos.aprovar",
		"Conferência",
		"Aprovar e liberar adiantamentos",
		["financeiro"]
	],
	[
		"notas.conferir",
		"Conferência",
		"Conferir ou rejeitar notas fiscais",
		["financeiro"]
	],
	[
		"devolucoes.confirmar",
		"Conferência",
		"Confirmar devoluções",
		["financeiro"]
	],
	[
		"prestacoes.aprovar",
		"Conferência",
		"Aprovar ou devolver prestações",
		["financeiro"]
	],
	[
		"prestacoes.conciliar",
		"Conferência",
		"Conciliar e reabrir jogos",
		["financeiro"]
	],
	[
		"emails.ver",
		"Integrações",
		"Ver a central de e-mails",
		["financeiro", "logistica"]
	],
	[
		"documentos.ver",
		"Integrações",
		"Ver documentos do Google Drive",
		["financeiro", "logistica"]
	],
	[
		"integracoes.conectar",
		"Integrações",
		"Conectar o próprio e-mail e Drive",
		["financeiro", "logistica"]
	],
	[
		"cartoes.lancar",
		"Cadastro",
		"Lançar compras no cartão de crédito",
		["logistica"]
	],
	[
		"cartoes.conferir",
		"Conferência",
		"Conferir compras no cartão de crédito",
		["financeiro"]
	],
	[
		"usuarios.gerenciar",
		"Administração",
		"Gerenciar usuários e permissões",
		[]
	]
].map(([id, grupo, descricao, perfis], ordem) => ({
	id,
	grupo,
	descricao,
	ordem,
	perfis: [...perfis, "admin"]
}));
new Intl.NumberFormat("pt-BR", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2
});
/** "1.234,56" ou "1234.5" → centavos (null se não for número) */
function centavos(t) {
	let s = String(t ?? "").replace(/[R$\s]/g, "");
	if (!s) return null;
	if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
	else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
	return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null;
}
const difDias = (a, b) => Math.round((Date.parse(b + "T12:00Z") - Date.parse(a + "T12:00Z")) / 864e5);
const limparCnpj = (t) => String(t || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
/** Dígitos verificadores do CNPJ, inclusive no formato alfanumérico. */
function dvCnpj(b12) {
	const dv = (s) => {
		let p = 2, t = 0;
		for (let i = s.length - 1; i >= 0; i--) {
			t += (s.charCodeAt(i) - 48) * p;
			p = p === 9 ? 2 : p + 1;
		}
		const r = t % 11;
		return r < 2 ? 0 : 11 - r;
	};
	const a = dv(b12);
	return `${a}${dv(b12 + a)}`;
}
const cnpjValido = (c) => /^[0-9A-Z]{12}\d{2}$/.test(c) && !/^(.)\1+$/.test(c) && dvCnpj(c.slice(0, 12)) === c.slice(12);
// shared/leitura.js
const PALAVRAS = [
	"Antecipado",
	"Adiantamento",
	"Adiantamentos",
	"Cartão de crédito",
	"Cartao de credito",
	"Cartão",
	"Cartao"
];
/** Sem acento, em minúsculas e com espaços simples: "Cartão  de CRÉDITO" → "cartao de credito". */
const norm = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[\s\u00a0]+/g, " ").trim();
const RAIZES = [...new Set(PALAVRAS.map(norm))].map((p) => [p, new RegExp(`(?<![a-z0-9])${p}`)]);
const acharPalavras = (...textos) => {
	const t = textos.map(norm).join(" \n ");
	return RAIZES.filter(([, r]) => r.test(t)).map(([p]) => p);
};
const ENT = {
	nbsp: " ",
	amp: "&",
	lt: "<",
	gt: ">",
	quot: "\"",
	apos: "'"
};
const textoDeHtml = (h) => String(h || "").replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "").replace(/<(br|\/p|\/div|\/tr|\/td|\/th|\/li|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
	if (e[0] !== "#") return ENT[e.toLowerCase()] ?? m;
	const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
	return n > 0 && n < 1114112 ? String.fromCodePoint(n) : "";
});
/** Separa a mensagem nova das respostas citadas abaixo dela. */
function partes(corpo) {
	const m = /^[ \t>*]*(?:(?:De|From):\s.{2,200}\r?\n(?:.*\r?\n){0,3}?[ \t>*]*(?:Enviad[ao](?: em)?|Sent|Data|Date):|-{3,}\s*(?:Mensagem original|Original Message|Forwarded message)|Em .{8,80} escreveu:)/im.exec(corpo || "");
	return m ? [corpo.slice(0, m.index), corpo.slice(m.index)] : [corpo || "", ""];
}
const unicos = (l) => [...new Set(l)], VALOR = String.raw`R\$\s*(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})(?!\d)`;
const valores = (t) => [...t.matchAll(new RegExp(VALOR, "g"))].map((m) => centavos(m[1])).filter(Boolean);
/** "ACP 101 – FORNECEDOR – R$ 1.000,00" é como a Logística identifica cada adiantamento. */
const acps = (t) => [...t.matchAll(new RegExp(String.raw`\bACP\s*(?:n[º°o.]*\s*)?(\d{2,7})\s*[–—-]\s*([^\n–—]{2,80}?)\s*[–—-]\s*${VALOR}`, "gi"))].map((m) => ({
	numero: m[1],
	fornecedor: m[2].trim(),
	valor: centavos(m[3])
}));
const notas = (t) => unicos([...t.matchAll(/\b(?:NFS-?e?|NF-?e?|DANFE|RPS|CT-?e|nota(?:s)? fisca(?:l|is))\b[\s:]*(?:n[º°o.]*[\s:]*)?(\d{2,9})(?![\d.,/]*\d)/gi)].map((m) => m[1].replace(/^0+(?=\d)/, "")));
function valorPrincipal(t, lista) {
	const v = valores(t);
	if (lista.length) return {
		valor: unicos(lista.map((a) => a.numero)).reduce((s, n) => s + lista.find((a) => a.numero === n).valor, 0),
		certo: true
	};
	if (!v.length) return {
		valor: null,
		certo: false
	};
	if (unicos(v).length === 1) return {
		valor: v[0],
		certo: true
	};
	const rot = [...t.matchAll(new RegExp(String.raw`\btotal\b[^\n$]{0,60}?\s*${VALOR}`, "gi"))].at(-1);
	if (rot) return {
		valor: centavos(rot[1]),
		certo: true
	};
	const soma = v.reduce((a, b) => a + b, 0), tot = v.length > 2 && v.find((x) => x * 2 === soma);
	if (tot) return {
		valor: tot,
		certo: true
	};
	return {
		valor: Math.max(...v),
		certo: false
	};
}
function pedidoSap(t) {
	return /\bdoc(?:umento)?\.?\s*(?:n[º°o.]*\s*)?SAP\s*(?:n[º°o.]*)?[\s:#]*(\d{4,12})/i.exec(t)?.[1] || /\bpedido(?:s)?(?:\s+de\s+compras?)?(?:\s+(?:no\s+)?SAP)?\s*(?:de\s+)?(?:n[º°o.]*)?[\s:#]*(\d{4,12})(?![.,]\d)/i.exec(t)?.[1] || /\bSAP\s*(?:n[º°o.]*)?[\s:#]*(\d{5,12})/i.exec(t)?.[1] || null;
}
function formas(t) {
	const n = norm(t), f = [];
	if (/\bpix\b/.test(n)) f.push("PIX");
	if (/\bted\b|transferencia bancaria/.test(n)) f.push("TED");
	if (/\bcartao\b/.test(n)) f.push("Cartão");
	if (/\bboleto\b/.test(n)) f.push("Boleto");
	if (/\b(em dinheiro|especie)\b/.test(n)) f.push("Dinheiro");
	return f;
}
const trecho = (t, r) => {
	const l = t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), i = l.findIndex((x) => r.test(norm(x)));
	return i < 0 ? "" : l[i].slice(0, 280);
};
const cnpjs = (t, proprios) => unicos([...t.matchAll(/(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d)/g)].map((m) => limparCnpj(m[0]))).filter((c) => cnpjValido(c) && !proprios.includes(c));
const limparNome = (s) => s.replace(/^[\s:•*-]+|[\s.;,)-]+$/g, "").replace(/\s+/g, " ").slice(0, 160);
const NAO_NOME = /^(?:c[óo]pia|confirma|pagamento|proposta|extras?\b|or[çc]amento|comprovante|nota)/i;
function acharFornecedor({ assunto, texto, remetente = "", lista, conhecidos, anexos }) {
	if (lista.length) return limparNome(lista[0].fornecedor);
	const n = norm(`${assunto}\n${texto}\n${remetente}`), c = conhecidos.filter((k) => norm(k).length > 4 && n.includes(norm(k)));
	if (c.length) return c.length === 1 ? c[0] : null;
	const m = /\b(?:fornecedor|favorecid[oa]|benefici[áa]ri[oa]|contratad[oa]|raz[ãa]o social)\s*:\s*([^\n]{3,120})/i.exec(texto) || /\bHospedagem(?:\s+e\s+Refei[çc][õo]es)?\s*(?::|\()\s*([^\n)|]{3,100})/i.exec(assunto) || /[–—-]\s*([^\n–—-]{3,80}\s(?:S\.?\/?A\.?|LTDA\.?|EIRELI|ME))\b/i.exec(assunto);
	if (m && !NAO_NOME.test(m[1].trim())) return limparNome(m[1]);
	for (const a of anexos) {
		const k = /^(.{3,80}?)[\s_-]+(?:NFS?-?e?|DANFE|RPS|CT-?e)\b/i.exec(a.nome) || /\b(?:NFS?-?e?|DANFE)[\s_-]*\d+[\s_-]+([^\d(]{3,80}?)(?:\s*\(|\.\w+$)/i.exec(a.nome);
		if (k && !NAO_NOME.test(k[1])) return limparNome(k[1].replace(/_/g, " "));
	}
	return null;
}
/** Acha o jogo citado ("BAH x CAM", nome do adversário ou competição) entre os cadastrados. */
function acharJogo(texto, quando, ops) {
	const m = [...texto.matchAll(/\b([A-Z]{3})\s*[xX×]\s*([A-Z]{3})\b/g)].map((x) => [x[1], x[2]]).find((x) => x.includes("CAM")), n = norm(texto), base = /\bsub[- ]?\d{2}\b|\bfeminin[oa]\b/.exec(n)?.[0];
	const ano = /\b(?:brasileiro|bra|mineiro|copa do brasil|cdb|libertadores|sul-americana)\.(\d{2})\b/.exec(n)?.[1], citado = m ? `${m[0]} x ${m[1]}` : null;
	let c = ops.filter((o) => !base || norm(`${o.competicao} ${o.centro_custo}`).includes(base)).filter((o) => !ano || o.data_jogo.slice(2, 4) === ano);
	const sigla = m && (m[0] === "CAM" ? m[1] : m[0]);
	if (sigla) c = c.filter((o) => o.sigla === sigla);
	else {
		const viagem = /viagem|jogo|partida|delegacao|hospedagem/.test(n), porNome = c.filter((o) => new RegExp(`(?<![a-z])${norm(o.adversario).replace(/[^a-z0-9 ]/g, ".")}(?![a-z])`).test(n)), porComp = viagem ? c.filter((o) => norm(o.competicao).length > 5 && n.includes(norm(o.competicao))) : [];
		c = viagem && porNome.length ? porNome : porComp;
	}
	const d = (o) => {
		const k = difDias(quando, o.data_jogo);
		return k >= 0 ? k : -k * 1.2;
	};
	c = c.filter((o) => d(o) <= 240).sort((a, b) => d(a) - d(b));
	if (!c.length) return {
		operacao_id: null,
		citado: citado && (base ? `${citado}, ${base}` : citado)
	};
	return {
		operacao_id: !!sigla && (c.length === 1 || d(c[1]) - d(c[0]) > 45) || c.length === 1 ? c[0].id : null,
		citado: citado || `CAM x ${c[0].sigla}`
	};
}
const PESOS = {
	adiantamento: [[/adiantamento|antecipad|\bacp\b/, 3], [/solicita\w* (?:de |o |um )?adiantamento|pagamento antecipado/, 2]],
	cartao: [[/\bcartao\b/, 3], [/cartao (?:de credito|corporativo|master|visa|elo)|fatura do cartao/, 2]],
	prestacao: [
		[/prestac(?:ao|oes) de contas/, 5],
		[/valores em aberto/, 6],
		[/conciliac|pendencias? d[eo]s? adiantamento|acerto de contas/, 4]
	],
	comprovante: [
		[/comprovante/, 4],
		[/comprovante d[eo]s? (?:pagamento|transferencia|adiantamento|pix|ted|deposito)/, 3],
		[/pagamento (?:realizado|efetuado|confirmado|reconhecido)|reconheceu o pagamento|segue o pagamento/, 4]
	],
	devolucao: [
		[/devoluc(?:ao|oes)|estorno|reembolso|restituic/, 4],
		[/devolv(?:er|ido|emos)/, 3],
		[/saldo a devolver/, 3]
	]
};
const PROPAGANDA = /descadastr|unsubscribe|cancelar (?:a )?inscricao|nao deseja (?:mais )?receber|acumule pontos|garante pontos|aproveite (?:a |nossa )?oferta/;
function classificar({ assunto, novo, remetente = "" }) {
	const a = norm(assunto), t = norm(novo);
	if (/(?:news|emkt|marketing|mkt|promo|relacionamento)[^@]*@|@[^@]*(?:news|emkt|mkt)/.test(remetente.toLowerCase()) || PROPAGANDA.test(t)) return {
		categoria: "outros",
		certeza: 80
	};
	const [[c, x], [, y]] = Object.entries(PESOS).map(([k, l]) => [k, l.reduce((s, [r, v]) => s + (r.test(a) ? v * 2 : 0) + (r.test(t) ? v : 0), 0)]).sort((x, y) => y[1] - x[1]);
	if (x < 4 || x - y < 3) return {
		categoria: "revisar",
		certeza: Math.min(45, x * 5)
	};
	return {
		categoria: c,
		certeza: Math.min(97, 50 + x * 2 + (x - y) * 2)
	};
}
/** ctx: { ops, fornecedores, cnpjsProprios }. e: { assunto, corpo, remetente_email, recebido_em, anexos } */
function lerEmail(e, { ops = [], fornecedores = [], cnpjsProprios = [] } = {}) {
	const [novo, citado] = partes(e.corpo), topo = `${e.assunto}\n${novo}`, tudo = `${e.assunto}\n${e.corpo}`, anexos = e.anexos || [], nomes = anexos.map((a) => a.nome.replace(/_/g, " ")).join("\n");
	const lista = acps(topo), v = valorPrincipal(topo, lista), jogo = acharJogo(topo, e.recebido_em.slice(0, 10), ops), jogo2 = jogo.operacao_id || jogo.citado ? jogo : acharJogo(citado, e.recebido_em.slice(0, 10), ops);
	const cart = /\bcartao\b/, adi = /adiantamento|antecipad|\bacp\b/, f = formas(topo), final = /\bfinal\s*:?\s*(\d{4})\b/i.exec(topo)?.[1], bandeira = /\b(master(?:card)?|visa|elo|amex|american express)\b/i.exec(topo)?.[1];
	return {
		palavras: acharPalavras(e.assunto, e.corpo),
		...classificar({
			assunto: e.assunto,
			novo,
			remetente: e.remetente_email
		}),
		fornecedor: acharFornecedor({
			assunto: e.assunto,
			texto: novo,
			remetente: e.remetente_nome,
			lista,
			conhecidos: fornecedores,
			anexos
		}),
		valor: v.valor,
		valor_certo: v.certo,
		pedido_sap: pedidoSap(topo) || pedidoSap(tudo),
		acps: unicos([...lista.map((a) => a.numero), ...[...topo.matchAll(/\bACP\s*(?:n[º°o.]*\s*)?(\d{2,7})\b/gi)].map((m) => m[1])]),
		notas: unicos([...notas(topo), ...notas(nomes)]).slice(0, 40),
		cnpj: cnpjs(topo, cnpjsProprios)[0] || null,
		forma: f.join(" ou ") || null,
		info_adiantamento: trecho(topo, adi) || trecho(tudo, adi),
		info_cartao: [
			trecho(topo, cart) || trecho(tudo, cart),
			final && `final ${final}`,
			bandeira && cart.test(norm(topo)) && bandeira
		].filter(Boolean).join(", "),
		final_cartao: final || null,
		operacao_id: jogo2.operacao_id,
		jogo_citado: jogo2.citado
	};
}
const DESPESA = [
	["Hospedagem", /hote(?:l|is|laria)|hosped|resort|pousada/],
	["Alimentação", /restaurante|refeic|aliment|lanche|buffet/],
	["Transporte terrestre", /onibus|fretamento|translado|transfer|van\b/],
	["Passagens", /passage(?:m|ns)|aere[ao]|linhas aereas|\bcte\b/],
	["Material esportivo", /material esportivo|uniforme/],
	["Saúde e fisioterapia", /farmacia|fisioterap|medic/],
	["Taxas e credenciamento", /credenciamento|\btaxas?\b/]
];
/** d: { nome, tipo (MIME), texto?, modificado_em } */
function lerDocumento(d, { ops = [], fornecedores = [], cnpjsProprios = [] } = {}) {
	const nome = d.nome.replace(/\.\w{2,5}$/, "").replace(/_/g, " "), texto = d.texto || "", n = norm(nome), tudo = `${nome}\n${texto}`, t = norm(texto.slice(0, 6e3)), folha = /spreadsheet|excel|csv/.test(d.tipo) || /\.(xlsx?|csv|ods)$/i.test(d.nome);
	const cat = [
		["comprovante", /comprovante|recibo|\bpgto\b|pagamento efetuado/],
		["nota", /\b(nfs?-?e?|danfe|nota fiscal|notas fiscais|ct-?e|rps)\b/],
		["prestacao", /prestacao de contas|conciliac/],
		["cartao", /\bcartao\b|fatura/],
		["adiantamento", /adiantamento|antecipad|\bacp\b/]
	].find(([, r]) => r.test(n))?.[0], noTexto = /comprovante de (?:pagamento|transferencia|pix|ted)/.test(t) ? "comprovante" : /danfe|nota fiscal (?:de servico|eletronica)|nfs-?e/.test(t) ? "nota" : /prestacao de contas/.test(t) ? "prestacao" : null;
	const v = valorPrincipal(nome, []), v2 = v.valor ? v : (() => {
		const m = /\b(?:valor\s+(?:total|l[íi]quido|do\s+documento|da\s+nota|pago)|total\s+(?:da\s+nota|geral))[^\n\d]{0,60}\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/i.exec(texto);
		return m ? {
			valor: centavos(m[1]),
			certo: true
		} : valorPrincipal(texto, []);
	})();
	const nums = notas(nome), numT = /\b(?:n[úu]mero da (?:NFS-?e|nota)|nota fiscal n[º°o.]*|DANFE[\s\S]{0,80}?N[º°o.]+)[\s:]*(\d{1,3}(?:\.\d{3})+|\d{2,15})/i.exec(texto)?.[1]?.replace(/\D/g, "").replace(/^0+/, "") || (noTexto === "nota" ? notas(texto.slice(0, 1500))[0] || /\bn[úu]mero\s*:?\s*(?:20\d\d\/)?0*(\d{1,12})\b(?!\/)/i.exec(texto.slice(0, 1500))?.[1] : null), jogo = acharJogo(tudo.slice(0, 4e3), d.modificado_em.slice(0, 10), ops), pa = /^(.{3,80}?)[\s-]+(?:NFS?-?e?|DANFE|RPS|CT-?e)\b/i.exec(nome) || /\b(?:NFS?-?e?|DANFE)[\s-]*\d+[\s-]+([^\d(]{3,80}?)(?:\s*\(|$)/i.exec(nome);
	const conhecido = fornecedores.filter((k) => norm(k).length > 4 && norm(tudo).includes(norm(k))).sort((a, b) => b.length - a.length)[0];
	return {
		categoria: cat || (folha ? "planilha" : noTexto || "revisar"),
		certeza: cat ? 85 : folha ? 75 : noTexto ? 65 : 20,
		planilha: folha,
		despesa: DESPESA.find(([, r]) => r.test(n))?.[0] || DESPESA.find(([, r]) => r.test(t))?.[0] || null,
		fornecedor: conhecido || pa && !NAO_NOME.test(pa[1]) && limparNome(pa[1]) || null,
		valor: v2.valor,
		notas: unicos([...nums, ...nums.length || !numT ? [] : [numT]]).slice(0, 20),
		cnpj: cnpjs(tudo, cnpjsProprios)[0] || null,
		acps: unicos([...nome.matchAll(/\bACP\s*(\d{2,7})\b/gi)].map((m) => m[1])),
		operacao_id: jogo.operacao_id,
		jogo_citado: jogo.citado
	};
}
const GENERICAS = new Set("hotel hoteis hotelaria restaurante ltda eireli comercio servicos administracao linhas aereas transportes turismo grupo brasil".split(" "));
const nomes = (s) => norm(s).split(/[^a-z0-9]+/).filter((x) => x.length > 3 && !GENERICAS.has(x));
function mesmoFornecedor(a, b) {
	if (!a || !b) return false;
	if (norm(a) === norm(b)) return true;
	const x = nomes(a), y = new Set(nomes(b));
	return x.length > 0 && y.size > 0 && x.filter((k) => y.has(k)).length / Math.min(x.length, y.size) >= .6;
}
/** Compara dois registros lidos e devolve pontos e motivos. Só vira sugestão com 50 pontos ou mais e dois motivos. */
function cruzar(a, b) {
	const comum = (k) => (a[k] || []).filter((x) => (b[k] || []).includes(x)), m = [], n = comum("notas"), c = comum("acps");
	let p = 0;
	if (n.length) {
		p += 40;
		m.push(`nota ${n.slice(0, 3).join(", ")}`);
	}
	if (c.length) {
		p += 45;
		m.push(`ACP ${c.slice(0, 3).join(", ")}`);
	}
	if (a.cnpj && a.cnpj === b.cnpj) {
		p += 30;
		m.push("mesmo CNPJ");
	}
	if (a.valor && a.valor === b.valor) {
		p += 35;
		m.push("mesmo valor");
	}
	if (mesmoFornecedor(a.fornecedor, b.fornecedor)) {
		p += 20;
		m.push("mesmo fornecedor");
	}
	if (a.operacao_id && a.operacao_id === b.operacao_id) {
		p += 15;
		m.push("mesmo jogo");
	}
	if (a.cnpj && b.cnpj && a.cnpj !== b.cnpj) p -= 40;
	return {
		pontos: Math.max(0, Math.min(99, p)),
		motivos: m,
		sugere: p >= 50 && m.length >= 2
	};
}
// server/integracoes/provedores.js
var ErroProvedor = class extends Error {
	constructor(msg, { reconectar = false, status = 0 } = {}) {
		super(msg);
		this.reconectar = reconectar;
		this.status = status;
	}
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function pedirToken(url, p, buscar) {
	const r = await buscar(url, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams(p),
		signal: AbortSignal.timeout(2e4)
	}), d = await r.json().catch(() => ({}));
	if (r.ok) return d;
	const vencida = [
		"invalid_grant",
		"interaction_required",
		"consent_required"
	].includes(d.error);
	throw new ErroProvedor(vencida ? "A autorização venceu ou foi retirada. Conecte de novo." : `O provedor recusou a autenticação (${d.error || r.status}).`, {
		reconectar: vencida,
		status: r.status
	});
}
/** Cliente de leitura. `renovar` devolve um token de acesso novo; `guardar` persiste a autorização quando o provedor a troca. */
function cliente({ renovar, buscar, bases }) {
	let token = null, ate = 0;
	const acesso = async (novo) => {
		if (novo || !token || Date.now() > ate) {
			const t = await renovar();
			token = t.access_token;
			ate = Date.now() + (Number(t.expires_in || 3600) - 120) * 1e3;
		}
		return token;
	};
	return async function ler(url, { headers = {}, cru = false, prazo = 1e400 } = {}) {
		if (!bases.some((b) => url.startsWith(b + "/"))) throw new ErroProvedor("Endereço fora do provedor.");
		for (let n = 0;; n++) {
			const r = await buscar(url, {
				method: "GET",
				headers: {
					...headers,
					authorization: `Bearer ${await acesso(false)}`
				},
				signal: AbortSignal.timeout(cru ? 6e4 : 3e4)
			});
			if (r.ok) return cru ? r : r.json();
			if (r.status === 401 && n === 0) {
				await r.body?.cancel();
				await acesso(true);
				continue;
			}
			const seg = Math.min(30, Number(r.headers.get("retry-after")) || 2 ** n);
			if ([
				429,
				500,
				502,
				503,
				504
			].includes(r.status) && n < 4 && Date.now() + seg * 1e3 < prazo) {
				await r.body?.cancel();
				await espera(seg * 1e3);
				continue;
			}
			const d = await r.json().catch(() => ({})), cod = d.error?.code || d.error?.status || r.status;
			throw new ErroProvedor(r.status === 403 ? `Acesso negado pelo provedor (${cod}). Verifique com o TI se o aplicativo está liberado.` : `O provedor respondeu com erro (${cod}).`, {
				status: r.status,
				reconectar: r.status === 401
			});
		}
	};
}
function microsoft({ id, segredo, locatario = "organizations", retorno, buscar = fetch, login = "https://login.microsoftonline.com", graph = "https://graph.microsoft.com/v1.0" }) {
	const oauth = `${login}/${locatario}/oauth2/v2.0`, escopo = "offline_access User.Read Mail.Read", ids = { prefer: "IdType=\"ImmutableId\"" };
	const campos = "id,internetMessageId,conversationId,subject,from,toRecipients,ccRecipients,receivedDateTime,body,hasAttachments,isDraft,parentFolderId,webLink";
	const base = {
		client_id: id,
		client_secret: segredo
	};
	return {
		nome: "microsoft",
		escopo,
		urlAutorizar: ({ estado, desafio, dica }) => `${oauth}/authorize?${new URLSearchParams({
			client_id: id,
			response_type: "code",
			redirect_uri: retorno,
			response_mode: "query",
			scope: escopo,
			state: estado,
			code_challenge: desafio,
			code_challenge_method: "S256",
			prompt: "select_account",
			...dica ? { login_hint: dica } : {}
		})}`,
		trocar: (code, code_verifier) => pedirToken(`${oauth}/token`, {
			...base,
			grant_type: "authorization_code",
			code,
			code_verifier,
			redirect_uri: retorno,
			scope: escopo
		}, buscar),
		abrir({ autorizacao, guardar }) {
			const ler = cliente({
				buscar,
				bases: [graph],
				renovar: async () => {
					const t = await pedirToken(`${oauth}/token`, {
						...base,
						grant_type: "refresh_token",
						refresh_token: autorizacao,
						scope: escopo
					}, buscar);
					if (t.refresh_token && t.refresh_token !== autorizacao) {
						autorizacao = t.refresh_token;
						await guardar(autorizacao);
					}
					return t;
				}
			});
			const msg = (m) => ({
				mensagem_id: m.id,
				internet_id: m.internetMessageId || m.id,
				conversa_id: m.conversationId || null,
				remetente_nome: m.from?.emailAddress?.name || "",
				remetente_email: (m.from?.emailAddress?.address || "").toLowerCase(),
				destinatarios: [...m.toRecipients || [], ...m.ccRecipients || []].slice(0, 60).map((r) => ({
					nome: r.emailAddress?.name || "",
					email: r.emailAddress?.address || ""
				})),
				assunto: m.subject || "",
				recebido_em: m.receivedDateTime,
				corpo: (m.body?.contentType === "html" ? textoDeHtml(m.body.content) : m.body?.content || "").replace(/\r/g, "").replace(/\0/g, ""),
				link: m.webLink || null,
				tem_anexos: !!m.hasAttachments,
				rascunho: !!m.isDraft,
				pasta: m.parentFolderId
			});
			return {
				endereco: async () => {
					const d = await ler(`${graph}/me?$select=mail,userPrincipalName`);
					return (d.mail || d.userPrincipalName).toLowerCase();
				},
				/** Percorre todas as mensagens do período, da mais recente para a mais antiga ou o contrário. Lixo, excluídos e rascunhos ficam de fora. */
				async *mensagens({ desde, ate, antigas, prazo }) {
					const fora = /* @__PURE__ */ new Set();
					for (const p of ["junkemail", "deleteditems"]) {
						const d = await ler(`${graph}/me/mailFolders/${p}?$select=id`, {
							headers: ids,
							prazo
						}).catch((e) => {
							if (e.status === 404) return null;
							throw e;
						});
						if (d) fora.add(d.id);
					}
					let url = `${graph}/me/messages?${new URLSearchParams({
						$filter: [desde && `receivedDateTime ge ${desde}`, ate && `receivedDateTime le ${ate}`].filter(Boolean).join(" and "),
						$orderby: `receivedDateTime ${antigas ? "desc" : "asc"}`,
						$select: campos,
						$top: "50"
					})}`;
					while (url) {
						const d = await ler(url, {
							headers: { prefer: `${ids.prefer}, outlook.body-content-type="text"` },
							prazo
						}), l = d.value.map(msg);
						url = d["@odata.nextLink"];
						yield {
							itens: l.filter((m) => !m.rascunho && !fora.has(m.pasta)),
							lidos: l.length,
							ultimo: l.at(-1)?.recebido_em,
							fim: !url
						};
					}
				},
				anexos: async (mid) => (await ler(`${graph}/me/messages/${encodeURIComponent(mid)}/attachments?$select=id,name,contentType,size,isInline`, { headers: ids })).value.filter((a) => !a.isInline).map((a) => ({
					anexo_id: a.id,
					nome: a.name || "anexo",
					tipo: a.contentType || "",
					tamanho: a.size || 0
				})),
				baixarAnexo: (mid, aid) => ler(`${graph}/me/messages/${encodeURIComponent(mid)}/attachments/${encodeURIComponent(aid)}/$value`, {
					headers: ids,
					cru: true
				}),
				original: async (mid) => {
					const { body } = await ler(`${graph}/me/messages/${encodeURIComponent(mid)}?$select=body`, { headers: ids });
					return body.contentType === "html" ? body.content : `<pre style="white-space:pre-wrap">${body.content.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`;
				}
			};
		}
	};
}
const TERMOS_NOME = [
	"nota fiscal",
	"NF",
	"NFS",
	"NFe",
	"DANFE",
	"comprovante",
	"recibo",
	"adiantamento",
	"antecipado",
	"cartão",
	"cartao",
	"fatura",
	"prestação de contas",
	"ACP"
], TERMOS_TEXTO = [
	"nota fiscal",
	"DANFE",
	"comprovante de pagamento",
	"adiantamento",
	"cartão de crédito",
	"prestação de contas"
];
const G = "application/vnd.google-apps.";
function google({ id, segredo, retorno, buscar = fetch, login = "https://accounts.google.com/o/oauth2/v2/auth", tokens = "https://oauth2.googleapis.com/token", api = "https://www.googleapis.com/drive/v3" }) {
	const escopo = "https://www.googleapis.com/auth/drive.readonly", base = {
		client_id: id,
		client_secret: segredo
	};
	const busca = `trashed = false and mimeType != '${G}folder' and (${[...TERMOS_NOME.map((t) => `name contains '${t}'`), ...TERMOS_TEXTO.map((t) => `fullText contains '"${t}"'`)].join(" or ")})`;
	return {
		nome: "google",
		escopo,
		busca,
		urlAutorizar: ({ estado, desafio, dica }) => `${login}?${new URLSearchParams({
			client_id: id,
			response_type: "code",
			redirect_uri: retorno,
			scope: escopo,
			state: estado,
			code_challenge: desafio,
			code_challenge_method: "S256",
			access_type: "offline",
			prompt: "consent",
			...dica ? { login_hint: dica } : {}
		})}`,
		trocar: (code, code_verifier) => pedirToken(tokens, {
			...base,
			grant_type: "authorization_code",
			code,
			code_verifier,
			redirect_uri: retorno
		}, buscar),
		abrir({ autorizacao }) {
			const ler = cliente({
				buscar,
				bases: [api],
				renovar: () => pedirToken(tokens, {
					...base,
					grant_type: "refresh_token",
					refresh_token: autorizacao
				}, buscar)
			});
			return {
				endereco: async () => (await ler(`${api}/about?fields=user(emailAddress)`)).user.emailAddress.toLowerCase(),
				async *arquivos({ desde, ate, marca, prazo }) {
					const q = [
						busca,
						desde && `modifiedTime >= '${desde}'`,
						ate && `modifiedTime <= '${ate}'`
					].filter(Boolean).join(" and ");
					do {
						const d = await ler(`${api}/files?${new URLSearchParams({
							q,
							pageSize: "100",
							spaces: "drive",
							supportsAllDrives: "true",
							includeItemsFromAllDrives: "true",
							fields: "nextPageToken,files(id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,webViewLink,owners(displayName,emailAddress))",
							...marca ? { pageToken: marca } : {}
						})}`, { prazo });
						marca = d.nextPageToken || null;
						yield {
							itens: d.files.map((f) => ({
								arquivo_id: f.id,
								nome: f.name,
								tipo: f.mimeType,
								tamanho: f.size ? Number(f.size) : null,
								assinatura: f.md5Checksum || null,
								criado_no_drive: f.createdTime || null,
								modificado_em: f.modifiedTime,
								link: f.webViewLink || null,
								proprietario: f.owners?.[0]?.displayName || f.owners?.[0]?.emailAddress || null
							})),
							lidos: d.files.length,
							marca,
							fim: !marca
						};
					} while (marca);
				},
				/** Documentos do Google saem em PDF; os demais, no formato original. */
				baixar: (aid, tipo) => ler(`${api}/files/${encodeURIComponent(aid)}${tipo.startsWith(G) ? `/export?mimeType=${encodeURIComponent("application/pdf")}` : "?alt=media&supportsAllDrives=true"}`, { cru: true })
			};
		}
	};
}
// server/integracoes/sincronizar.js
const iso = (d, ms = 0) => new Date(new Date(d).getTime() + ms).toISOString(), LIMITE_PDF = 6291456;
async function textoPdf(resposta) {
	if (Number(resposta.headers.get("content-length")) > LIMITE_PDF) {
		await resposta.body?.cancel();
		return "";
	}
	const b = new Uint8Array(await resposta.arrayBuffer());
	if (b.length > LIMITE_PDF || String.fromCharCode(...b.subarray(0, 5)) !== "%PDF-") return "";
	const { extractText, getDocumentProxy } = await import("unpdf"), pdf = await getDocumentProxy(b);
	try {
		const { text } = await extractText(pdf, { mergePages: false });
		return text.slice(0, 4).join("\n").slice(0, 2e4);
	} finally {
		await pdf.destroy?.();
	}
}
const inserir = async (q, tabela, o, conflito) => {
	const c = Object.keys(o);
	return (await q(`insert into ${tabela} (${c.join(", ")}) values (${c.map((_, i) => `$${i + 1}`).join(", ")}) on conflict ${conflito} returning id`, Object.values(o))).rows[0]?.id;
};
/** Marca como lido antes de abrir: um PDF que derrube a execução não trava a fila. Falha passageira do provedor devolve o item para a próxima vez. */
async function lerPdf(q, tabela, id, baixar) {
	await q(`update ${tabela} set lido = true where id = $1`, [id]);
	try {
		return await textoPdf(await baixar());
	} catch (e) {
		if (e.reconectar || e.status === 429 || e.status >= 500 || e.name === "TimeoutError") {
			await q(`update ${tabela} set lido = false where id = $1`, [id]);
			throw e;
		}
		return "";
	}
}
/** Os jogos e fornecedores já cadastrados ajudam a reconhecer o que o e-mail cita. */
async function contexto(q, cnpjsProprios) {
	return {
		cnpjsProprios,
		ops: (await q("select id, sigla, adversario, competicao, centro_custo, to_char(data_jogo, 'YYYY-MM-DD') as data_jogo from operacoes")).rows,
		fornecedores: (await q("select distinct fornecedor from notas")).rows.map((r) => r.fornecedor)
	};
}
/** deps: { db, provedores, cofre, cnpjsProprios }. Devolve { novos, lidos, completa, erro } ou null se já houver uma em andamento. */
async function sincronizarConta(deps, contaId, { origem = "automatica", prazoMs = 25e3 } = {}) {
	const { db, provedores, cofre, cnpjsProprios = [] } = deps, q = db.consulta, prazo = Date.now() + prazoMs, sobra = (ms = 0) => Date.now() + ms < prazo;
	const conta = (await q("update contas_conectadas c set travada_ate = now() + ($2 || ' milliseconds')::interval where id = $1 and status <> 'desconectada' and segredo is not null and (travada_ate is null or travada_ate < now()) and exists (select 1 from usuarios u where u.id = c.usuario_id and u.ativo) returning *", [contaId, String(prazoMs + 9e4)])).rows[0];
	if (!conta) return null;
	const sid = (await q("insert into sincronizacoes (conta_id, origem) values ($1, $2) returning id", [contaId, origem])).rows[0].id, r = {
		lidos: 0,
		novos: 0,
		completa: false,
		erro: null,
		reconectar: false
	};
	try {
		const prov = provedores[conta.provedor];
		if (!prov) throw new ErroProvedor("Esta integração não está configurada no servidor.");
		const dono = `${conta.usuario_id}:${conta.provedor}`, cli = prov.abrir({
			autorizacao: cofre.abrir(conta.segredo, dono),
			guardar: (t) => q("update contas_conectadas set segredo = $2 where id = $1", [contaId, cofre.fechar(t, dono)])
		});
		const ctx = await contexto(q, cnpjsProprios);
		r.completa = await (conta.provedor === "microsoft" ? correio : drive)({
			q,
			db,
			conta,
			cli,
			ctx,
			r,
			prazo,
			sobra
		});
		if (sobra()) {
			await religar(q, conta.id, ctx);
			await sugerir(q, conta.usuario_id);
		}
	} catch (e) {
		if (!(e instanceof ErroProvedor)) console.error("sincronização", contaId, e.message);
		r.erro = e instanceof ErroProvedor ? e.message : "A sincronização parou por uma falha inesperada. Ela continua do mesmo ponto na próxima vez.";
		r.reconectar = !!e.reconectar;
	}
	await q("update sincronizacoes set fim = now(), lidos = $2, novos = $3, completa = $4, erro = $5 where id = $1", [
		sid,
		r.lidos,
		r.novos,
		r.completa,
		r.erro
	]);
	await q("update contas_conectadas set travada_ate = null, erro = $2, status = case when status = 'desconectada' then status when $3 then 'reconectar' when $2::text is null then 'ativa' else status end, ultima_sincronizacao = case when $2::text is null then now() else ultima_sincronizacao end where id = $1", [
		contaId,
		r.erro,
		r.reconectar
	]);
	return r;
}
async function correio({ q, db, conta, cli, ctx, r, prazo, sobra }) {
	const guardar = async (m) => {
		if (!acharPalavras(m.assunto, m.corpo).length) return;
		if ((await q("select 1 from emails where conta_id = $1 and internet_id = $2", [conta.id, m.internet_id])).rows.length) return;
		const { tem_anexos, rascunho, pasta, ...e } = m, anexos = tem_anexos ? await cli.anexos(m.mensagem_id) : [], { destinatarios, ...resto } = e, lido = lerEmail({
			...e,
			anexos
		}, ctx);
		await db.transacao(async (q) => {
			const id = await inserir(q, "emails", {
				...resto,
				corpo: resto.corpo.slice(0, 12e4),
				assunto: resto.assunto.slice(0, 1e3),
				destinatarios: JSON.stringify(destinatarios),
				conta_id: conta.id,
				...lido
			}, "on constraint email_unico do nothing");
			if (!id) return;
			r.novos++;
			for (const a of anexos) await inserir(q, "email_anexos", {
				email_id: id,
				...a,
				lido: !/pdf/i.test(a.tipo + a.nome)
			}, "(email_id, anexo_id) do nothing");
		});
	};
	let emDia = false;
	for await (const p of cli.mensagens({
		desde: iso(conta.novos_ate, -36e5),
		prazo
	})) {
		for (const m of p.itens) await guardar(m);
		r.lidos += p.lidos;
		emDia = p.fim;
		if (p.ultimo) await q("update contas_conectadas set novos_ate = greatest(novos_ate, $2::timestamptz) where id = $1", [conta.id, p.ultimo]);
		if (!sobra()) break;
	}
	if (!emDia) return false;
	let fim = conta.historico_fim;
	if (!fim) for await (const p of cli.mensagens({
		ate: iso(conta.historico_ate),
		antigas: true,
		prazo
	})) {
		for (const m of p.itens) await guardar(m);
		r.lidos += p.lidos;
		fim = p.fim;
		await q("update contas_conectadas set historico_ate = coalesce($2::timestamptz, historico_ate), historico_fim = $3 where id = $1", [
			conta.id,
			p.ultimo || null,
			p.fim
		]);
		if (!sobra()) break;
	}
	while (fim && sobra(4e3)) {
		const l = (await q("select a.id, a.anexo_id, a.nome, e.mensagem_id, e.recebido_em from email_anexos a join emails e on e.id = a.email_id where e.conta_id = $1 and not a.lido order by e.recebido_em desc limit 10", [conta.id])).rows;
		if (!l.length) return true;
		for (const a of l) {
			if (!sobra()) return false;
			const texto = await lerPdf(q, "email_anexos", a.id, () => cli.baixarAnexo(a.mensagem_id, a.anexo_id)), d = lerDocumento({
				nome: a.nome,
				tipo: "application/pdf",
				texto,
				modificado_em: iso(a.recebido_em)
			}, ctx);
			await q("update email_anexos set lido = true, notas = $2, cnpj = $3, valor = $4, fornecedor = $5 where id = $1", [
				a.id,
				d.notas,
				d.cnpj,
				d.valor,
				d.fornecedor
			]);
		}
	}
	return false;
}
async function drive({ q, conta, cli, ctx, r, prazo, sobra }) {
	const guardar = async (f) => {
		const { despesa, valor, notas, cnpj, acps, ...l } = lerDocumento(f, ctx), pdf = /pdf|google-apps\.(document|spreadsheet)/.test(f.tipo);
		const v = Object.values({
			conta_id: conta.id,
			...f,
			categoria: l.categoria,
			certeza: l.certeza,
			planilha: l.planilha,
			despesa,
			fornecedor: l.fornecedor,
			valor,
			notas,
			cnpj,
			acps,
			operacao_id: l.operacao_id,
			jogo_citado: l.jogo_citado,
			lido: !pdf
		});
		const c = [
			"conta_id",
			...Object.keys(f),
			"categoria",
			"certeza",
			"planilha",
			"despesa",
			"fornecedor",
			"valor",
			"notas",
			"cnpj",
			"acps",
			"operacao_id",
			"jogo_citado",
			"lido"
		];
		if ((await q(`insert into documentos as d (${c.join(", ")}) values (${c.map((_, i) => `$${i + 1}`).join(", ")}) on conflict on constraint documento_unico do update set nome = excluded.nome, tamanho = excluded.tamanho, assinatura = excluded.assinatura, link = excluded.link, modificado_em = excluded.modificado_em, lido = d.lido and d.assinatura is not distinct from excluded.assinatura and (d.modificado_em = excluded.modificado_em or d.assinatura is not null) returning (xmax = 0) as novo`, v)).rows[0]?.novo) r.novos++;
	};
	const ini = (/* @__PURE__ */ new Date()).toISOString();
	for await (const p of cli.arquivos({
		desde: iso(conta.novos_ate, -36e5),
		prazo
	})) {
		for (const f of p.itens) await guardar(f);
		r.lidos += p.lidos;
		if (p.fim) await q("update contas_conectadas set novos_ate = $2 where id = $1", [conta.id, ini]);
		else if (!sobra()) return false;
	}
	let fim = conta.historico_fim, marca = conta.historico_marca;
	while (!fim) try {
		for await (const p of cli.arquivos({
			ate: iso(conta.historico_ate),
			marca,
			prazo
		})) {
			for (const f of p.itens) await guardar(f);
			r.lidos += p.lidos;
			fim = p.fim;
			await q("update contas_conectadas set historico_marca = $2, historico_fim = $3 where id = $1", [
				conta.id,
				p.marca,
				p.fim
			]);
			if (!fim && !sobra()) return false;
		}
	} catch (e) {
		if (!(marca && e.status === 400)) throw e;
		marca = null;
	}
	while (sobra(4e3)) {
		const l = (await q("select id, arquivo_id, nome, tipo, tamanho, modificado_em, status from documentos where conta_id = $1 and not lido order by modificado_em desc limit 10", [conta.id])).rows;
		if (!l.length) return true;
		for (const a of l) {
			if (!sobra()) return false;
			const texto = a.tamanho > LIMITE_PDF ? "" : await lerPdf(q, "documentos", a.id, () => cli.baixar(a.arquivo_id, a.tipo)), d = lerDocumento({
				...a,
				texto,
				modificado_em: iso(a.modificado_em)
			}, ctx);
			await q("update documentos set lido = true, notas = $2, cnpj = $3, acps = $4, categoria = case when status = 'novo' then $5 else categoria end, certeza = $6, despesa = $7, fornecedor = case when status = 'novo' then $8 else fornecedor end, valor = case when status = 'novo' then $9 else valor end, operacao_id = case when status = 'novo' then $10 else operacao_id end, jogo_citado = $11 where id = $1", [
				a.id,
				d.notas,
				d.cnpj,
				d.acps,
				d.categoria,
				d.certeza,
				d.despesa,
				d.fornecedor,
				d.valor,
				d.operacao_id,
				d.jogo_citado
			]);
		}
	}
	return false;
}
/** Um jogo cadastrado depois do e-mail ainda é reconhecido, enquanto o item não foi conferido. */
async function religar(q, conta, ctx) {
	for (const [t, ler, campos] of [[
		"emails",
		(x) => lerEmail({
			...x,
			remetente_email: "",
			recebido_em: iso(x.quando)
		}, ctx),
		"assunto, corpo, recebido_em as quando"
	], [
		"documentos",
		(x) => lerDocumento({
			nome: x.nome,
			tipo: "",
			modificado_em: iso(x.quando)
		}, ctx),
		"nome, modificado_em as quando"
	]]) for (const x of (await q(`select id, ${campos} from ${t} where conta_id = $1 and status = 'novo' and operacao_id is null and jogo_citado is not null order by id desc limit 300`, [conta])).rows) {
		const o = ler(x).operacao_id;
		if (o) await q(`update ${t} set operacao_id = $2 where id = $1 and status = 'novo'`, [x.id, o]);
	}
}
/** Sugere pares e-mail ↔ documento e e-mail/documento ↔ registro já lançado, sempre dentro das contas da mesma pessoa. */
async function sugerir(q, usuarioId) {
	const meu = "conta_id in (select id from contas_conectadas where usuario_id = $1)";
	const es = (await q(`select e.id, e.categoria, e.fornecedor, e.valor, e.cnpj, e.acps, e.notas, e.operacao_id, coalesce((select json_agg(json_build_object('notas', a.notas, 'cnpj', a.cnpj, 'valor', a.valor, 'fornecedor', a.fornecedor)) from email_anexos a where a.email_id = e.id and a.lido), '[]') as anexos from emails e where e.${meu} and e.status <> 'descartado' and e.categoria <> 'outros' order by e.recebido_em desc limit 3000`, [usuarioId])).rows;
	const ds = (await q(`select id, categoria, fornecedor, valor, cnpj, acps, notas, operacao_id from documentos where ${meu} and status <> 'descartado' order by modificado_em desc limit 3000`, [usuarioId])).rows;
	const ns = (await q("select id, operacao_id, fornecedor, cnpj, valor, numero from notas")).rows.map((n) => ({
		...n,
		notas: [n.numero.replace(/^0+(?=\d)/, "")],
		acps: []
	}));
	const ads = (await q("select a.id, a.operacao_id, a.documento, (select sum(i.quantidade * i.valor_unitario)::bigint from adiantamento_itens i where i.adiantamento_id = a.id) as valor from adiantamentos a where a.status <> 'rascunho'")).rows.map((a) => ({
		...a,
		acps: /(\d{2,7})/.exec(a.documento || "")?.slice(1) || [],
		notas: [],
		cnpj: null,
		fornecedor: null
	}));
	let n = 0;
	const por = async (o, c) => {
		if (await inserir(q, "vinculos", {
			...o,
			pontos: c.pontos,
			motivos: c.motivos
		}, "on constraint vinculo_unico do nothing")) n++;
	};
	const melhor = (a, l) => {
		const m = l.map((b) => [b, cruzar(a, b)]).filter((x) => x[1].sugere).sort((x, y) => y[1].pontos - x[1].pontos);
		return m.filter((x) => x[1].pontos >= m[0][1].pontos - 15).slice(0, 4);
	};
	const junto = (e, b) => [e, ...e.anexos.map((a) => ({
		...e,
		...a,
		acps: e.acps,
		operacao_id: e.operacao_id,
		notas: a.notas || [],
		fornecedor: a.fornecedor || e.fornecedor
	}))].map((x) => cruzar(x, b)).sort((x, y) => y.pontos - x.pontos)[0];
	const melhorE = (e, l) => {
		const m = l.map((b) => [b, junto(e, b)]).filter((x) => x[1].sugere).sort((x, y) => y[1].pontos - x[1].pontos);
		return m.filter((x) => x[1].pontos >= m[0][1].pontos - 15).slice(0, 6);
	};
	for (const e of es) {
		for (const [d, c] of melhorE(e, ds)) await por({
			email_id: e.id,
			documento_id: d.id
		}, c);
		for (const [x, c] of melhorE(e, ns)) await por({
			email_id: e.id,
			nota_id: x.id
		}, c);
		if (e.categoria !== "cartao") for (const [x, c] of melhorE(e, ads)) await por({
			email_id: e.id,
			adiantamento_id: x.id
		}, c);
	}
	for (const d of ds) for (const [x, c] of melhor(d, ns)) await por({
		documento_id: d.id,
		nota_id: x.id
	}, c);
	return n;
}
async function sincronizarTodas(deps, { prazoMs = 1e5 } = {}) {
	const fim = Date.now() + prazoMs, r = [];
	for (const c of (await deps.db.consulta("select id from contas_conectadas where status = 'ativa' and segredo is not null order by ultima_sincronizacao nulls first")).rows) {
		const sobra = fim - Date.now();
		if (sobra < 5e3) break;
		const x = await sincronizarConta(deps, c.id, {
			origem: "automatica",
			prazoMs: Math.min(sobra, 6e4)
		});
		if (x) r.push({
			conta: c.id,
			lidos: x.lidos,
			novos: x.novos,
			completa: x.completa,
			falhou: !!x.erro
		});
	}
	return r;
}
// server/integracoes/index.js
/** Lê a configuração do ambiente. Sem as variáveis, a integração fica desligada e o resto do sistema segue normal. */
function configurar(env, extra = {}) {
	const site = (env.ENDERECO_PUBLICO || "").replace(/\/$/, ""), p = {}, volta = (n) => `${site}/api/integracoes/${n}/retorno`;
	if (!site || !env.CHAVE_INTEGRACOES) return {
		provedores: p,
		cofre: null
	};
	if (!/^https:\/\//.test(site) && !/^http:\/\/localhost(:\d+)?$/.test(site)) throw new Error("ENDERECO_PUBLICO precisa começar com https:// (ou http://localhost em teste).");
	if (env.MICROSOFT_CLIENTE_ID && env.MICROSOFT_CLIENTE_SEGREDO) p.microsoft = microsoft({
		id: env.MICROSOFT_CLIENTE_ID,
		segredo: env.MICROSOFT_CLIENTE_SEGREDO,
		locatario: env.MICROSOFT_LOCATARIO || "organizations",
		retorno: volta("microsoft"),
		...extra.microsoft
	});
	if (env.GOOGLE_CLIENTE_ID && env.GOOGLE_CLIENTE_SEGREDO) p.google = google({
		id: env.GOOGLE_CLIENTE_ID,
		segredo: env.GOOGLE_CLIENTE_SEGREDO,
		retorno: volta("google"),
		...extra.google
	});
	return {
		provedores: p,
		cofre: criarCofre(env.CHAVE_INTEGRACOES),
		cnpjsProprios: (env.CNPJS_PROPRIOS || "").split(",").map((c) => c.replace(/\D/g, "")).filter(Boolean),
		minutos: Number(env.SINCRONIZAR_A_CADA) || 0
	};
}
// server/integracoes/funcao.js
const h = (t) => createHash("sha256").update(String(t)).digest();
function criarFuncao(env, pg, extra) {
	const esquema = env.DB_ESQUEMA || "prestacao";
	if (!/^[a-z][a-z0-9_]{0,40}$/.test(esquema)) throw new Error("DB_ESQUEMA inválido.");
	pg.types.setTypeParser(20, Number);
	pg.types.setTypeParser(1082, (v) => v);
	const cfg = configurar(env, extra);
	return async (req) => {
		const dito = req.headers.get("x-chave-agendamento") || "";
		if (req.method !== "POST" || !env.CHAVE_AGENDAMENTO || env.CHAVE_AGENDAMENTO.length < 24 || !timingSafeEqual(h(dito), h(env.CHAVE_AGENDAMENTO))) return new Response("{\"erro\":\"não autorizado\"}", { status: 401 });
		const pool = new pg.Pool({
			connectionString: env.SUPABASE_DB_URL || env.DATABASE_URL,
			max: 2,
			verify: (c, pronto) => c.query(`set search_path to ${esquema}`).then(() => pronto(), pronto)
		});
		pool.on("error", () => {});
		const db = {
			consulta: (q, p) => pool.query(q, p),
			async transacao(f) {
				const c = await pool.connect();
				try {
					await c.query("begin");
					const r = await f((q, p) => c.query(q, p));
					await c.query("commit");
					return r;
				} catch (e) {
					await c.query("rollback").catch(() => {});
					throw e;
				} finally {
					c.release();
				}
			}
		};
		try {
			return Response.json({ contas: await sincronizarTodas({
				db,
				...cfg
			}, { prazoMs: Number(env.PRAZO_MS) || 5e4 }) });
		} catch (e) {
			console.error("sincronização", e.message);
			return new Response("{\"erro\":\"falha na sincronização\"}", { status: 500 });
		} finally {
			await pool.end().catch(() => {});
		}
	};
}
export { criarFuncao };
