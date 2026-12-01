import type { PublicBranding, UserSummary } from "@crm/contracts";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, login } from "../../api";
import { Logo } from "../../shared/components/Logo";
import { applyStudioFavicon } from "../../shared/lib/favicon";

export function LoginPage({
  onLogin,
}: {
  onLogin: (user: UserSummary) => void;
}) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const passwordId = useId();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [branding, setBranding] = useState<PublicBranding | null>(null);

  // Logotipo do estúdio no login e na aba; sem logotipo (ou sem resposta), fica a marca do produto.
  useEffect(() => {
    let alive = true;
    api
      .publicBranding()
      .then((data) => {
        if (!alive) return;
        setBranding(data);
        applyStudioFavicon(data.logoDataUrl);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const session = await login(email, password);
      onLogin(session.user);
      navigate("/");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Não foi possível entrar.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-story">
        {branding?.logoDataUrl ? (
          <div className="brand login-studio-brand">
            <img
              className="login-studio-logo"
              src={branding.logoDataUrl}
              alt={`Logotipo ${branding.name}`.trim()}
            />
            {branding.name && (
              <span className="brand-name">{branding.name}</span>
            )}
          </div>
        ) : (
          <Logo />
        )}
        <div className="story-copy">
          <span className="eyebrow light">Gestão do estúdio, sem ruído</span>
          <h1>
            Mais presença no cuidado.
            <br />
            Menos tempo na operação.
          </h1>
          <p>
            Agenda, clientes e prontuários conectados em uma experiência simples
            para toda a equipe.
          </p>
        </div>
      </section>
      <section className="login-panel">
        <div className="login-card">
          <span className="eyebrow">Bem-vinda de volta</span>
          <h2>Acesse seu estúdio</h2>
          <p>Use suas credenciais para continuar.</p>
          <form onSubmit={submit}>
            <label>
              E-mail
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
              />
            </label>
            <div className="login-field">
              <label htmlFor={passwordId}>Senha</label>
              <div className="password-field">
                <input
                  id={passwordId}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  aria-pressed={showPassword}
                  disabled={loading}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword ? (
                    <EyeOff size={16} aria-hidden="true" />
                  ) : (
                    <Eye size={16} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            <button className="primary-button full" disabled={loading}>
              {loading ? "Entrando…" : "Entrar"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
