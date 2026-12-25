// Junta o motor de sincronização num arquivo só para a Edge Function do Supabase.
import { rolldown } from 'rolldown';
const b = await rolldown({ input: 'server/integracoes/funcao.js', external: ['unpdf', 'pg', /^node:/], platform: 'node' });
await b.write({ file: 'supabase/functions/sincronizar/motor.js', format: 'esm', codeSplitting: false }); console.log('supabase/functions/sincronizar/motor.js gerado');
