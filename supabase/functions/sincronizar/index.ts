// Sincroniza e-mail e Drive. É chamada pelo agendamento (supabase/agendamento.sql), não pelo navegador.
import pg from 'pg';
// @ts-ignore: gerado por "npm run funcao"
import { criarFuncao } from './motor.js';
Deno.serve(criarFuncao(Deno.env.toObject(), pg));
