const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Missing Supabase credentials");
}

const semSessao = {
  auth: { persistSession: false, autoRefreshToken: false },
};

/**
 * Client do banco (service_role), compartilhado por toda a aplicação.
 *
 * NUNCA chame aqui métodos que abrem sessão (signInWithPassword, signUp,
 * setSession, verifyOtp...): o supabase-js guarda a sessão em memória, mesmo
 * com persistSession: false, e passa a mandar o token do usuário no lugar da
 * service_role em todas as consultas seguintes. Para isso, use
 * createAuthClient().
 */
const supabase = createClient(supabaseUrl, supabaseKey, semSessao);

/** Client descartável para login e cadastro: um por requisição. */
const createAuthClient = () =>
  createClient(supabaseUrl, supabaseKey, semSessao);

module.exports = supabase;
module.exports.createAuthClient = createAuthClient;
