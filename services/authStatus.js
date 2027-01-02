/** Falha de rede ou do próprio Supabase, e não credencial recusada. */
const indisponivel = (error) => !error.status || error.status >= 500;

const FORA_DO_AR = {
  code: 'AUTH_UNAVAILABLE',
  message: 'Serviço indisponível no momento. Tente novamente em instantes.',
};

module.exports = { indisponivel, FORA_DO_AR };
