/* ============================================================================
   Villa Vip Country Store — Sessão (vitrine e painel)
   O access token vale 1 hora. VVSession.fetch() renova a sessão sozinho quando
   ele vence, para ninguém ser mandado ao login no meio do uso. Sync Services.
   ========================================================================== */
(function (global) {
  "use strict";

  const KEYS = { token: "token", refresh: "refresh_token", user: "user" };
  const FOLGA_MS = 60_000; // renova um pouco antes de vencer
  const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

  function salvar({ token, refreshToken, user }) {
    localStorage.setItem(KEYS.token, token);
    if (refreshToken) localStorage.setItem(KEYS.refresh, refreshToken);
    if (user) localStorage.setItem(KEYS.user, JSON.stringify(user));
  }

  function limpar() {
    try { Object.values(KEYS).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
  }

  function venceEm(token) {
    try {
      const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(atob(b64)).exp * 1000;
    } catch { return Infinity; } // token ilegível: deixa o servidor decidir
  }

  /**
   * Devolve um token novo, ou null se a sessão acabou de vez. Falha de rede ou
   * servidor fora do ar lança erro: não é motivo para deslogar.
   */
  async function renovar(tokenVelho) {
    const executar = async () => {
      // Outra aba pode ter renovado enquanto esta esperava.
      const atual = ler(KEYS.token);
      if (atual && atual !== tokenVelho) return atual;
      const refreshToken = ler(KEYS.refresh);
      if (!refreshToken) return null;
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (res.status === 401 || res.status === 400) return null;
      if (!res.ok) throw new Error("Não foi possível renovar a sessão");
      const nova = await res.json();
      // A pessoa pode ter saído enquanto a resposta vinha.
      if (ler(KEYS.refresh) !== refreshToken) return ler(KEYS.token);
      salvar(nova);
      return nova.token;
    };
    // Uma renovação por vez entre abas: o refresh token só vale uma vez.
    return navigator.locks ? navigator.locks.request("vv-refresh", executar) : umaPorVez(executar);
  }

  let emCurso = null;
  const umaPorVez = (fn) => (emCurso ??= fn().finally(() => { emCurso = null; }));

  /** fetch com Authorization. Devolve null quando é preciso entrar de novo. */
  async function autenticado(url, opts = {}) {
    let token = ler(KEYS.token);
    if (!token) return null;
    if (venceEm(token) - Date.now() < FOLGA_MS) {
      token = await renovar(token);
      if (!token) return null;
    }
    const enviar = (t) =>
      fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${t}` } });

    let res = await enviar(token);
    if (res.status === 401) {
      token = await renovar(token);
      if (!token) return null;
      res = await enviar(token);
      if (res.status === 401) return null;
    }
    return res;
  }

  global.VVSession = { salvar, limpar, fetch: autenticado };
})(window);
