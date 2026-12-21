import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "./shell";
import { useFocus } from "./store";
import { biologyNotes } from "./model";
import { focusApi } from "./api";
type AuthMode = "signup" | "signin" | "forgot" | "reset";

const titles: Record<AuthMode, string> = {
  signup: "Create an account",
  signin: "Welcome back.",
  forgot: "Forgot your password?",
  reset: "Choose a new password",
};
const guidance: Record<AuthMode, string> = {
  signup: "Create an account to save your notes and revision history.",
  signin: "Sign in to your learning workspace.",
  forgot: "Enter your email to request a password reset link.",
  reset: "Enter and confirm your new password.",
};
const actions: Record<AuthMode, string> = {
  signup: "Get started",
  signin: "Sign in",
  forgot: "Send reset link",
  reset: "Reset password",
};

export function Auth({ initialMode }: { initialMode: "signin" | "reset" }) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const { authenticate, loading, signOut } = useFocus();
  const navigate = useNavigate();
  const signup = mode === "signup";
  const disabled = busy || loading;

  useEffect(() => {
    if (initialMode === "reset") {
      setMode("reset");
      setToken(new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "");
    }
  }, [initialMode]);

  function changeMode(next: AuthMode) {
    setMode(next);
    setPassword("");
    setConfirmation("");
    setShow(false);
    setError("");
    setMessage("");
    if (mode === "reset") {
      setToken(null);
      void navigate({ to: "/auth", search: {}, hash: "", replace: true });
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (mode === "forgot") {
        const result = await focusApi.forgotPassword(email);
        setMessage(result.message);
      } else if (mode === "reset") {
        if (password !== confirmation) {
          setError("The passwords do not match.");
          return;
        }
        if (!token) {
          setError("This reset link is missing. Request a fresh link.");
          return;
        }
        await focusApi.resetPassword(token, password);
        await signOut().catch(() => {});
        changeMode("signin");
        setMessage("Password reset. Sign in with your new password.");
      } else {
        await authenticate(email, password, signup ? name.trim() : undefined);
        await navigate({ to: "/" });
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <section className="auth-story">
        <Link to="/">
          <Brand />
        </Link>
        <h1>Learning, in a way that works for you.</h1>
        <p>
          A little more clarity. A little less overwhelm. Meet your personal space for focused notes
          and thoughtful revision.
        </p>
        <div className="auth-preview">
          {biologyNotes.slice(0, 2).map((n) => (
            <article key={n.id} className={`note-card ${n.color}`}>
              <div className="note-topic">{n.topic}</div>
              <h3>{n.title}</h3>
              <p>{n.text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="auth-form-wrap">
        <form className="auth-form" onSubmit={submit}>
          <span className="eyebrow">STAY FOCUSED. LEARN YOUR WAY.</span>
          <h1 className="mt-4">{titles[mode]}</h1>
          <p>{guidance[mode]}</p>
          {signup && (
            <>
              <label htmlFor="name" className="field-label">
                Your name
              </label>
              <input
                id="name"
                required
                disabled={disabled}
                autoComplete="name"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
              />
            </>
          )}
          {mode !== "reset" && (
            <>
              <label htmlFor="email" className="field-label">
                Email address
              </label>
              <input
                id="email"
                type="email"
                required
                disabled={disabled}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </>
          )}
          {mode !== "forgot" && (
            <>
              <label htmlFor="password" className="field-label">
                {mode === "reset" ? "New password" : "Password"}
              </label>
              <div className="password-field">
                <input
                  id="password"
                  type={show ? "text" : "password"}
                  required
                  disabled={disabled}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  minLength={mode === "signin" ? undefined : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "signin" ? "Your password" : "At least 8 characters"}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  aria-label={show ? "Hide password" : "Show password"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </Button>
              </div>
            </>
          )}
          {mode === "reset" && (
            <>
              <label htmlFor="confirmation" className="field-label">
                Confirm new password
              </label>
              <input
                id="confirmation"
                type={show ? "text" : "password"}
                required
                disabled={disabled}
                autoComplete="new-password"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
              />
            </>
          )}
          {mode === "signin" && (
            <Button
              variant="link"
              type="button"
              className="mt-2 h-auto p-0"
              disabled={busy}
              onClick={() => changeMode("forgot")}
            >
              Forgot password?
            </Button>
          )}
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          {message && <p role="status">{message}</p>}
          {mode === "reset" && token === "" && (
            <p className="error-text" role="alert">
              This reset link is missing. Request a fresh link.
            </p>
          )}
          <Button
            className="auth-submit"
            type="submit"
            disabled={disabled || (mode === "reset" && !token)}
          >
            {busy ? "Working…" : actions[mode]}
            <ArrowRight />
          </Button>
          <div className="auth-switch">
            {mode === "signin" && "New to Focus Frame?"}
            {signup && "Already have an account?"}
            <Button
              variant="link"
              type="button"
              disabled={busy}
              onClick={() => changeMode(mode === "signin" ? "signup" : "signin")}
            >
              {mode === "signin"
                ? "Create an account"
                : mode === "signup"
                  ? "Sign in"
                  : "Back to sign in"}
            </Button>
            {mode === "reset" && (
              <Button
                variant="link"
                type="button"
                disabled={busy}
                onClick={() => changeMode("forgot")}
              >
                Request a fresh link
              </Button>
            )}
          </div>
          <Button variant="ghost" asChild className="w-full">
            <Link to="/">
              Explore the demo <ArrowRight />
            </Link>
          </Button>
          <div className="demo-label">
            <ShieldCheck size={13} className="inline mr-1" />
            Guest notes stay on this device. Account notes are saved to your workspace.
          </div>
        </form>
      </section>
    </div>
  );
}
