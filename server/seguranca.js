import { scrypt as s, randomBytes, timingSafeEqual, createHash, randomInt } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(s), CUSTO = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export async function gerarHash(senha) { const sal = randomBytes(16); return `scrypt$${sal.toString('base64')}$${(await scrypt(senha, sal, 32, CUSTO)).toString('base64')}`; }
const FALSO = await gerarHash(randomBytes(12).toString('hex'));
/** Sem usuário, ainda calcula um hash: o tempo de resposta não revela quais e-mails existem. */
export async function conferirSenha(senha, hash) {
  const [, sal, h] = (hash || FALSO).split('$'), a = Buffer.from(h, 'base64');
  const b = await scrypt(senha, Buffer.from(sal, 'base64'), 32, CUSTO);
  return timingSafeEqual(a, b) && !!hash;
}
export const novoToken = () => randomBytes(32).toString('base64url');
export const resumo = t => createHash('sha256').update(t).digest('hex');
const LETRAS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const senhaTemporaria = () => Array.from({ length: 14 }, (_, i) => i === 4 || i === 9 ? '-' : LETRAS[randomInt(LETRAS.length)]).join('');
/** Trava de tentativas: 8 falhas em 15 minutos por chave. */
export function criarTrava(max = 8, janela = 15 * 60e3) {
  const m = new Map();
  setInterval(() => { const t = Date.now(); for (const [k, v] of m) if (v.ate < t) m.delete(k); }, 60e3).unref();
  return {
    presa: k => { const v = m.get(k); return !!v && v.ate > Date.now() && v.n >= max; },
    falha: k => { const v = m.get(k); if (!v || v.ate < Date.now()) m.set(k, { n: 1, ate: Date.now() + janela }); else v.n++; },
    limpa: k => m.delete(k),
  };
}
