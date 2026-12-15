import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "./shell";
import { useFocus } from "./store";
import { biologyNotes } from "./model";
export function Auth() {
  const [signup, setSignup] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const { authenticate, loading } = useFocus();
  const navigate = useNavigate();
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await authenticate(email, password, signup ? name.trim() : undefined);
      await navigate({ to: "/" });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Sign-in failed. Please try again.");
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
          <h1 className="mt-4">{signup ? "Your next chapter starts here." : "Welcome back."}</h1>
          <p>
            {signup
              ? "Create an account to save your notes and revision history."
              : "Your notes and your next small step are waiting."}
          </p>
          {signup && (
            <>
              <label htmlFor="name" className="field-label">
                Your name
              </label>
              <input
                id="name"
                required
                disabled={loading}
                autoComplete="name"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
              />
            </>
          )}
          <label htmlFor="email" className="field-label">
            Email address
          </label>
          <input
            id="email"
            type="email"
            required
            disabled={loading}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
          <label htmlFor="password" className="field-label">
            Password
          </label>
          <div className="password-field">
            <input
              id="password"
              type={show ? "text" : "password"}
              required
              disabled={loading}
              autoComplete={signup ? "new-password" : "current-password"}
              minLength={signup ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={signup ? "At least 8 characters" : "Your password"}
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
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <Button className="auth-submit" type="submit" disabled={loading}>
            {signup ? "Get started" : "Sign in"}
            <ArrowRight />
          </Button>
          <div className="auth-switch">
            {signup ? "Already have an account?" : "New to Focus Frame?"}
            <Button
              variant="link"
              type="button"
              onClick={() => {
                setSignup(!signup);
                setError("");
              }}
            >
              {signup ? "Sign in" : "Create an account"}
            </Button>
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
