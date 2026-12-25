// Imitação local da Microsoft Graph e do Google Drive. Guarda cada chamada para provar que só há leitura.
const pdf = linhas => { // PDF mínimo com texto de verdade
  const c = `BT /F1 12 Tf 50 750 Td 16 TL ${linhas.map(l => `(${l.replace(/[()\\]/g, '\\$&')}) Tj T*`).join(' ')} ET`, o = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${c.length}>>stream\n${c}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let s = '%PDF-1.4\n'; const p = []; o.forEach((x, i) => { p.push(s.length); s += `${i + 1} 0 obj${x}endobj\n`; }); const x = s.length;
  return Buffer.from(`${s}xref\n0 6\n0000000000 65535 f \n${p.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, 'latin1');
};
const j = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', ...headers } });
export function falsos() {
  const F = { chamadas: [], mensagens: [], anexos: {}, arquivos: [], conteudos: {}, falhar: [], invalidar: false, tokens: {}, renovacoes: 0, endereco: 'logistica@clube.example', pdf };
  const autorizado = o => F.tokens[o.headers.authorization?.slice(7)] || /^Bearer acesso-/.test(o.headers.authorization || '');
  F.buscar = async (url, o = {}) => {
    const u = new URL(url), p = u.searchParams; F.chamadas.push({ metodo: o.method || 'GET', host: u.host, caminho: decodeURIComponent(u.pathname), q: Object.fromEntries(p), corpo: o.body ? Object.fromEntries(o.body) : null });
    if (F.falhar.length && !/token/.test(u.pathname)) { const f = F.falhar.shift(); if (f) return j({ error: { code: f.cod || 'erro' } }, f.status, f.headers); }
    if (/token$/.test(u.pathname)) {
      const b = Object.fromEntries(o.body); if (F.invalidar) return j({ error: 'invalid_grant' }, 400);
      if (b.grant_type === 'authorization_code' && (b.code !== 'codigo-bom' || !b.code_verifier)) return j({ error: 'invalid_grant' }, 400);
      F.renovacoes++; return j({ access_token: `acesso-${F.renovacoes}`, expires_in: 3600, ...(u.host.includes('microsoft') || b.grant_type === 'authorization_code' ? { refresh_token: `renovacao-secreta-${F.renovacoes}` } : {}) });
    }
    if (!autorizado(o)) return j({ error: { code: 'semtoken' } }, 401);
    if (u.host === 'graph.microsoft.com') {
      const c = decodeURIComponent(u.pathname).replace('/v1.0/me', ''); let m;
      if (c === '') return j({ mail: F.endereco });
      if ((m = /^\/mailFolders\/(\w+)$/.exec(c))) return j({ id: `pasta-${m[1]}` });
      if (c === '/messages') {
        const f = p.get('$filter'), ge = /ge (\S+)/.exec(f)?.[1], le = /le (\S+)/.exec(f)?.[1], desc = /desc/.test(p.get('$orderby')), sk = Number(p.get('$skip') || 0), n = F.pagina || 50;
        const l = F.mensagens.filter(x => (!ge || x.receivedDateTime >= ge) && (!le || new Date(x.receivedDateTime) <= new Date(le))).sort((a, b) => (a.receivedDateTime < b.receivedDateTime ? -1 : 1) * (desc ? -1 : 1));
        const prox = new URL(u); prox.searchParams.set('$skip', sk + n); return j({ value: l.slice(sk, sk + n), ...(sk + n < l.length ? { '@odata.nextLink': prox.href } : {}) });
      }
      if ((m = /^\/messages\/([^/]+)\/attachments$/.exec(c))) return j({ value: (F.anexos[m[1]] || []).map(({ dados, ...a }) => a) });
      if ((m = /^\/messages\/([^/]+)\/attachments\/([^/]+)\/\$value$/.exec(c))) return new Response(F.anexos[m[1]].find(a => a.id === m[2]).dados);
      if ((m = /^\/messages\/([^/]+)$/.exec(c))) return j({ body: { contentType: 'html', content: '<p>original</p><script>alert(1)</script>' } });
    }
    if (u.host === 'www.googleapis.com') {
      const c = u.pathname.replace('/drive/v3', ''); let m;
      if (c === '/about') return j({ user: { emailAddress: F.endereco } });
      if (c === '/files') { const q = p.get('q'), ge = /modifiedTime >= '([^']+)'/.exec(q)?.[1], le = /modifiedTime <= '([^']+)'/.exec(q)?.[1], n = F.pagina || 100, i = Number(p.get('pageToken') || 0), l = F.arquivos.filter(x => (!ge || x.modifiedTime >= ge) && (!le || x.modifiedTime <= le)); return j({ files: l.slice(i, i + n), ...(i + n < l.length ? { nextPageToken: String(i + n) } : {}) }); }
      if ((m = /^\/files\/([^/]+)/.exec(c))) return new Response(F.conteudos[m[1]] || 'texto');
    }
    return j({ error: { code: 'naoexiste' } }, 404);
  };
  F.email = (id, dias, assunto, corpo, extra = {}) => F.mensagens.push({ id, internetMessageId: `<${id}@x>`, subject: assunto, from: { emailAddress: { name: 'Fornecedor Teste', address: 'contato@fornecedor.example' } }, toRecipients: [{ emailAddress: { name: 'Logística', address: F.endereco } }], ccRecipients: [], receivedDateTime: new Date(Date.now() - dias * 864e5).toISOString().replace(/\.\d+/, ''), body: { contentType: 'text', content: corpo }, hasAttachments: false, isDraft: false, parentFolderId: 'entrada', ...extra });
  F.arquivo = (id, dias, name, extra = {}) => F.arquivos.push({ id, name, mimeType: 'application/pdf', size: '1000', md5Checksum: `md5-${id}`, createdTime: new Date(Date.now() - dias * 864e5).toISOString(), modifiedTime: new Date(Date.now() - dias * 864e5).toISOString(), webViewLink: 'https://drive.google.com/x', owners: [{ displayName: 'Caio' }], ...extra });
  return F;
}
