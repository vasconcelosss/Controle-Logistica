const demo = __PREVIA__ ? await import('./api-previa.js') : null;
export class ErroApi extends Error { constructor(status, msg) { super(msg); this.status = status; } }
async function pedir(rota, { corpo, ...o } = {}) {
  let r;
  try { r = await fetch('/api/' + rota, { credentials: 'same-origin', ...o, headers: { 'x-galo': '1' }, body: corpo === undefined ? o.body : JSON.stringify(corpo) }); }
  catch { throw new ErroApi(0, 'Sem conexão com o servidor. Verifique a internet e tente de novo.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, d.erro || 'Não foi possível concluir.');
  return d;
}
const via = f => async (...a) => { await new Promise(r => setTimeout(r, 220)); try { return structuredClone(await f(...a)); } catch (e) { throw new ErroApi(e.status || 400, e.message); } };
export const api = demo ? Object.fromEntries(Object.entries(demo.api).map(([k, f]) => [k, k.startsWith('url') ? f : via(f)])) : {
  info: () => pedir('info'),
  entrar: p => pedir('login', { method: 'POST', corpo: p }),
  sair: () => pedir('sair', { method: 'POST' }),
  senha: p => pedir('senha', { method: 'POST', corpo: p }),
  dados: () => pedir('dados'),
  acao: (n, p) => pedir('acoes/' + n, { method: 'POST', corpo: p }),
  anexar: (nota, arq) => pedir(`anexos/${nota}?nome=${encodeURIComponent(arq.name)}`, { method: 'POST', body: arq }),
  urlAnexo: nota => `/api/anexos/${nota}`,
  consultar: (tipo, f) => pedir(`${tipo}?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`),
  item: (tipo, id) => pedir(`${tipo}/${id}`),
  integrar: (nome, o) => pedir(`integracoes/${nome}/${o}`, { method: 'POST', corpo: {} }),
  urlArquivo: (tipo, id, parte) => `/api/${tipo}/${id}/${parte}`,
};
