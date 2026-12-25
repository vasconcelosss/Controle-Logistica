// A autorização de cada conta é gravada cifrada. A chave vem de CHAVE_INTEGRACOES e nunca vai para o banco nem para o navegador.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';
export function criarCofre(chave) {
  const k = Buffer.from(String(chave || ''), 'base64'); if (k.length !== 32) throw new Error('CHAVE_INTEGRACOES precisa ter 32 bytes em base64. Gere com: npm run chave');
  return {
    fechar(t, dono) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv); c.setAAD(Buffer.from(dono)); const d = Buffer.concat([c.update(t, 'utf8'), c.final()]); return ['v1', iv, c.getAuthTag(), d].map(x => typeof x === 'string' ? x : x.toString('base64')).join('.'); },
    abrir(t, dono) { const [, iv, tag, d] = t.split('.').map((x, i) => i ? Buffer.from(x, 'base64') : x), c = createDecipheriv('aes-256-gcm', k, iv); c.setAAD(Buffer.from(dono)); c.setAuthTag(tag); return Buffer.concat([c.update(d), c.final()]).toString('utf8'); },
  };
}
