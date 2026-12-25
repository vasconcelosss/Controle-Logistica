import { randomBytes } from 'node:crypto';
console.log(`CHAVE_INTEGRACOES=${randomBytes(32).toString('base64')}\nCHAVE_AGENDAMENTO=${randomBytes(32).toString('base64url')}\n\nGuarde num cofre de senhas. Sem a primeira chave, as contas conectadas precisam ser autorizadas de novo.`);
