// Microsoft Graph (Outlook) e Google Drive pelas APIs oficiais, com OAuth 2.0 + PKCE.
// Somente leitura: as permissões pedidas não permitem escrever, e `ler` só faz GET.
import { textoDeHtml } from '../../shared/leitura.js';
export class ErroProvedor extends Error { constructor(msg, { reconectar = false, status = 0 } = {}) { super(msg); this.reconectar = reconectar; this.status = status; } }
const espera = ms => new Promise(r => setTimeout(r, ms));

async function pedirToken(url, p, buscar) {
  const r = await buscar(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(p), signal: AbortSignal.timeout(20e3) }), d = await r.json().catch(() => ({}));
  if (r.ok) return d;
  const vencida = ['invalid_grant', 'interaction_required', 'consent_required'].includes(d.error);
  throw new ErroProvedor(vencida ? 'A autorização venceu ou foi retirada. Conecte de novo.' : `O provedor recusou a autenticação (${d.error || r.status}).`, { reconectar: vencida, status: r.status });
}
/** Cliente de leitura. `renovar` devolve um token de acesso novo; `guardar` persiste a autorização quando o provedor a troca. */
function cliente({ renovar, buscar, bases }) {
  let token = null, ate = 0;
  const acesso = async novo => { if (novo || !token || Date.now() > ate) { const t = await renovar(); token = t.access_token; ate = Date.now() + (Number(t.expires_in || 3600) - 120) * 1e3; } return token; };
  return async function ler(url, { headers = {}, cru = false, prazo = Infinity } = {}) {
    if (!bases.some(b => url.startsWith(b + '/'))) throw new ErroProvedor('Endereço fora do provedor.'); // o token nunca sai para outro site
    for (let n = 0; ; n++) {
      const r = await buscar(url, { method: 'GET', headers: { ...headers, authorization: `Bearer ${await acesso(false)}` }, signal: AbortSignal.timeout(cru ? 60e3 : 30e3) });
      if (r.ok) return cru ? r : r.json();
      if (r.status === 401 && n === 0) { await r.body?.cancel(); await acesso(true); continue; }
      const seg = Math.min(30, Number(r.headers.get('retry-after')) || 2 ** n);
      if ([429, 500, 502, 503, 504].includes(r.status) && n < 4 && Date.now() + seg * 1e3 < prazo) { await r.body?.cancel(); await espera(seg * 1e3); continue; }
      const d = await r.json().catch(() => ({})), cod = d.error?.code || d.error?.status || r.status;
      throw new ErroProvedor(r.status === 403 ? `Acesso negado pelo provedor (${cod}). Verifique com o TI se o aplicativo está liberado.` : `O provedor respondeu com erro (${cod}).`, { status: r.status, reconectar: r.status === 401 });
    }
  };
}

export function microsoft({ id, segredo, locatario = 'organizations', retorno, buscar = fetch, login = 'https://login.microsoftonline.com', graph = 'https://graph.microsoft.com/v1.0' }) {
  const oauth = `${login}/${locatario}/oauth2/v2.0`, escopo = 'offline_access User.Read Mail.Read', ids = { prefer: 'IdType="ImmutableId"' };
  const campos = 'id,internetMessageId,conversationId,subject,from,toRecipients,ccRecipients,receivedDateTime,body,hasAttachments,isDraft,parentFolderId,webLink';
  const base = { client_id: id, client_secret: segredo };
  return {
    nome: 'microsoft', escopo,
    urlAutorizar: ({ estado, desafio, dica }) => `${oauth}/authorize?${new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri: retorno, response_mode: 'query', scope: escopo, state: estado, code_challenge: desafio, code_challenge_method: 'S256', prompt: 'select_account', ...(dica ? { login_hint: dica } : {}) })}`,
    trocar: (code, code_verifier) => pedirToken(`${oauth}/token`, { ...base, grant_type: 'authorization_code', code, code_verifier, redirect_uri: retorno, scope: escopo }, buscar),
    abrir({ autorizacao, guardar }) {
      const ler = cliente({ buscar, bases: [graph], renovar: async () => { const t = await pedirToken(`${oauth}/token`, { ...base, grant_type: 'refresh_token', refresh_token: autorizacao, scope: escopo }, buscar); if (t.refresh_token && t.refresh_token !== autorizacao) { autorizacao = t.refresh_token; await guardar(autorizacao); } return t; } });
      const msg = m => ({ mensagem_id: m.id, internet_id: m.internetMessageId || m.id, conversa_id: m.conversationId || null, remetente_nome: m.from?.emailAddress?.name || '', remetente_email: (m.from?.emailAddress?.address || '').toLowerCase(), destinatarios: [...(m.toRecipients || []), ...(m.ccRecipients || [])].slice(0, 60).map(r => ({ nome: r.emailAddress?.name || '', email: r.emailAddress?.address || '' })),
        assunto: m.subject || '', recebido_em: m.receivedDateTime, corpo: (m.body?.contentType === 'html' ? textoDeHtml(m.body.content) : m.body?.content || '').replace(/\r/g, '').replace(/\0/g, ''), link: m.webLink || null, tem_anexos: !!m.hasAttachments, rascunho: !!m.isDraft, pasta: m.parentFolderId });
      return {
        endereco: async () => { const d = await ler(`${graph}/me?$select=mail,userPrincipalName`); return (d.mail || d.userPrincipalName).toLowerCase(); },
        /** Percorre todas as mensagens do período, da mais recente para a mais antiga ou o contrário. Lixo, excluídos e rascunhos ficam de fora. */
        async *mensagens({ desde, ate, antigas, prazo }) {
          const fora = new Set(); for (const p of ['junkemail', 'deleteditems']) { const d = await ler(`${graph}/me/mailFolders/${p}?$select=id`, { headers: ids, prazo }).catch(e => { if (e.status === 404) return null; throw e; }); if (d) fora.add(d.id); }
          const q = new URLSearchParams({ $filter: [desde && `receivedDateTime ge ${desde}`, ate && `receivedDateTime le ${ate}`].filter(Boolean).join(' and '), $orderby: `receivedDateTime ${antigas ? 'desc' : 'asc'}`, $select: campos, $top: '50' });
          let url = `${graph}/me/messages?${q}`;
          while (url) { const d = await ler(url, { headers: { prefer: `${ids.prefer}, outlook.body-content-type="text"` }, prazo }), l = d.value.map(msg); url = d['@odata.nextLink']; yield { itens: l.filter(m => !m.rascunho && !fora.has(m.pasta)), lidos: l.length, ultimo: l.at(-1)?.recebido_em, fim: !url }; }
        },
        anexos: async mid => (await ler(`${graph}/me/messages/${encodeURIComponent(mid)}/attachments?$select=id,name,contentType,size,isInline`, { headers: ids })).value.filter(a => !a.isInline).map(a => ({ anexo_id: a.id, nome: a.name || 'anexo', tipo: a.contentType || '', tamanho: a.size || 0 })),
        baixarAnexo: (mid, aid) => ler(`${graph}/me/messages/${encodeURIComponent(mid)}/attachments/${encodeURIComponent(aid)}/$value`, { headers: ids, cru: true }),
        original: async mid => { const { body } = await ler(`${graph}/me/messages/${encodeURIComponent(mid)}?$select=body`, { headers: ids }); return body.contentType === 'html' ? body.content : `<pre style="white-space:pre-wrap">${body.content.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`; },
      };
    },
  };
}

const TERMOS_NOME = ['nota fiscal', 'NF', 'NFS', 'NFe', 'DANFE', 'comprovante', 'recibo', 'adiantamento', 'antecipado', 'cartão', 'cartao', 'fatura', 'prestação de contas', 'ACP'], TERMOS_TEXTO = ['nota fiscal', 'DANFE', 'comprovante de pagamento', 'adiantamento', 'cartão de crédito', 'prestação de contas'];
const G = 'application/vnd.google-apps.';
export function google({ id, segredo, retorno, buscar = fetch, login = 'https://accounts.google.com/o/oauth2/v2/auth', tokens = 'https://oauth2.googleapis.com/token', api = 'https://www.googleapis.com/drive/v3' }) {
  const escopo = 'https://www.googleapis.com/auth/drive.readonly', base = { client_id: id, client_secret: segredo };
  const busca = `trashed = false and mimeType != '${G}folder' and (${[...TERMOS_NOME.map(t => `name contains '${t}'`), ...TERMOS_TEXTO.map(t => `fullText contains '"${t}"'`)].join(' or ')})`;
  return {
    nome: 'google', escopo, busca,
    urlAutorizar: ({ estado, desafio, dica }) => `${login}?${new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri: retorno, scope: escopo, state: estado, code_challenge: desafio, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent', ...(dica ? { login_hint: dica } : {}) })}`,
    trocar: (code, code_verifier) => pedirToken(tokens, { ...base, grant_type: 'authorization_code', code, code_verifier, redirect_uri: retorno }, buscar),
    abrir({ autorizacao }) {
      const ler = cliente({ buscar, bases: [api], renovar: () => pedirToken(tokens, { ...base, grant_type: 'refresh_token', refresh_token: autorizacao }, buscar) });
      return {
        endereco: async () => (await ler(`${api}/about?fields=user(emailAddress)`)).user.emailAddress.toLowerCase(),
        async *arquivos({ desde, ate, marca, prazo }) {
          const q = [busca, desde && `modifiedTime >= '${desde}'`, ate && `modifiedTime <= '${ate}'`].filter(Boolean).join(' and ');
          do {
            const d = await ler(`${api}/files?${new URLSearchParams({ q, pageSize: '100', spaces: 'drive', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', fields: 'nextPageToken,files(id,name,mimeType,size,md5Checksum,createdTime,modifiedTime,webViewLink,owners(displayName,emailAddress))', ...(marca ? { pageToken: marca } : {}) })}`, { prazo });
            marca = d.nextPageToken || null;
            yield { itens: d.files.map(f => ({ arquivo_id: f.id, nome: f.name, tipo: f.mimeType, tamanho: f.size ? Number(f.size) : null, assinatura: f.md5Checksum || null, criado_no_drive: f.createdTime || null, modificado_em: f.modifiedTime, link: f.webViewLink || null, proprietario: f.owners?.[0]?.displayName || f.owners?.[0]?.emailAddress || null })), lidos: d.files.length, marca, fim: !marca };
          } while (marca);
        },
        /** Documentos do Google saem em PDF; os demais, no formato original. */
        baixar: (aid, tipo) => ler(`${api}/files/${encodeURIComponent(aid)}${tipo.startsWith(G) ? `/export?mimeType=${encodeURIComponent('application/pdf')}` : '?alt=media&supportsAllDrives=true'}`, { cru: true }),
      };
    },
  };
}
export const ehGoogle = tipo => tipo.startsWith(G);
