const supabase = require('../config/supabase');
const { createAuthClient } = require('../config/supabase');
const { isAdminEmail } = require('../services/adminService');
const { indisponivel, FORA_DO_AR } = require('../services/authStatus');

/** Mensagens do Supabase Auth traduzidas; o resto vira um texto genérico. */
const MENSAGENS = {
  'Email not confirmed': 'Por favor, confirme seu e-mail antes de entrar.',
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'User already registered': 'Este e-mail já tem conta. Entre com sua senha.',
  'email rate limit exceeded': 'Muitos cadastros seguidos. Aguarde alguns minutos e tente de novo.',
  'New password should be different from the old password.':
    'A nova senha precisa ser diferente da atual.',
};
function traduzir(error, padrao) {
  if (MENSAGENS[error.message]) return MENSAGENS[error.message];
  if (error.code === 'weak_password') return 'Senha fraca. Use ao menos 6 caracteres, com letras e números.';
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') return 'Confira o e-mail digitado.';
  return padrao;
}
const textoPreenchido = (v) => typeof v === 'string' && v.trim() !== '';

const register = async (req, res) => {
  const { nome, email, senha } = req.body;
  if (![nome, email, senha].every(textoPreenchido)) {
    return res.status(400).json({ message: 'Preencha nome, e-mail e senha.' });
  }

  try {
    // Usando o Auth Nativo do Supabase (que dispara o e-mail de confirmação)
    const { data, error } = await createAuthClient().auth.signUp({
      email,
      password: senha,
      options: {
        data: {
          nome: nome
        }
      }
    });

    if (error) {
      console.error("Supabase Error:", error);
      return res.status(400).json({ message: traduzir(error, 'Não foi possível criar a conta. Tente novamente.') });
    }
    
    res.status(201).json({ message: 'Usuário criado com sucesso! Verifique seu e-mail.' });
  } catch (error) {
    console.error("Server Error:", error);
    res.status(500).json({ message: 'Erro no servidor' });
  }
};

const login = async (req, res) => {
  const { email, senha } = req.body;
  if (![email, senha].every(textoPreenchido)) {
    return res.status(400).json({ message: 'Preencha e-mail e senha.' });
  }

  try {
    const { data, error } = await createAuthClient().auth.signInWithPassword({
      email,
      password: senha,
    });

    if (error) {
      if (indisponivel(error)) return res.status(503).json(FORA_DO_AR);
      return res.status(401).json({ message: traduzir(error, 'Não foi possível entrar. Tente novamente.') });
    }

    const { session, user } = data;
    const isAdmin = await isAdminEmail(user.email);

    // Retorna o formato exato que o frontend já espera
    res.json({ 
      token: session.access_token,
      refreshToken: session.refresh_token,
      user: { 
        id: user.id, 
        nome: user.user_metadata?.nome || user.email.split('@')[0], 
        email: user.email,
        isAdmin: isAdmin
      } 
    });
  } catch (error) {
    console.error("Server Error:", error);
    res.status(500).json({ message: 'Erro no servidor' });
  }
};

/**
 * POST /api/auth/refresh — troca o refresh token por uma sessão nova.
 *
 * O access token do Supabase vale 1 hora. Sem esta rota, quem estivesse com o
 * painel aberto era mandado para o login no meio do trabalho.
 */
const refresh = async (req, res) => {
  const { refreshToken } = req.body;
  if (!textoPreenchido(refreshToken)) {
    return res.status(400).json({ message: 'Sessão inválida.' });
  }
  try {
    const { data, error } = await createAuthClient().auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (error && indisponivel(error)) return res.status(503).json(FORA_DO_AR);
    if (error || !data?.session) {
      return res.status(401).json({ message: 'Sessão expirada. Entre novamente.' });
    }
    res.json({
      token: data.session.access_token,
      refreshToken: data.session.refresh_token,
    });
  } catch (error) {
    console.error('Refresh error:', error);
    res.status(503).json(FORA_DO_AR);
  }
};

/**
 * PUT /api/auth/profile — edita o nome e (opcionalmente) a senha.
 *
 * Usa a Admin API (chave service_role) com o `id` que veio da sessão
 * validada no authMiddleware — nunca de um id enviado pelo cliente. Não
 * exige relogar: devolvemos o `user` atualizado para o front regravar o
 * localStorage.
 */
const updateProfile = async (req, res) => {
  const { nome, senha } = req.body;

  const novoNome = typeof nome === 'string' ? nome.trim() : '';
  if (!novoNome) {
    return res.status(400).json({ message: 'O nome não pode ficar vazio.' });
  }
  if (senha != null && String(senha).length > 0 && String(senha).length < 6) {
    return res
      .status(400)
      .json({ message: 'A nova senha precisa ter ao menos 6 caracteres.' });
  }

  try {
    const attrs = { user_metadata: { ...req.user.user_metadata, nome: novoNome } };
    if (senha) attrs.password = String(senha);

    const { data, error } = await supabase.auth.admin.updateUserById(
      req.user.id,
      attrs
    );

    if (error) {
      console.error('Supabase admin.updateUserById error:', error);
      return res.status(400).json({ message: traduzir(error, 'Não foi possível salvar o perfil.') });
    }

    const user = data.user;
    const isAdmin = await isAdminEmail(user.email);

    res.json({
      message: 'Perfil atualizado com sucesso!',
      user: {
        id: user.id,
        nome: user.user_metadata?.nome || user.email.split('@')[0],
        email: user.email,
        isAdmin,
      },
    });
  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ message: 'Erro no servidor' });
  }
};

module.exports = { register, login, refresh, updateProfile };
