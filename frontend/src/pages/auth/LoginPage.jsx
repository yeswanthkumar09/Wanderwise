import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail } from 'lucide-react';
import { Badge, Button, Card, Input } from '@/components/ui';
import { getRoleHomeRoute, useAuthStore } from '@/stores/useAuthStore';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useAuthStore((s) => s.login);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsVerification, setNeedsVerification] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setNeedsVerification(false);

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await login({ email: email.trim(), password });
      const redirectTo = location.state?.from || getRoleHomeRoute(user.role);
      navigate(redirectTo, { replace: true });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to sign in.');
      if (error.code === 'EMAIL_NOT_VERIFIED') {
        setNeedsVerification(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card radius="lg" elevated className="p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <Badge tone="sage">Account Sign In</Badge>
        <h1 className="font-editorial text-3xl text-ink-primary">
          Welcome back to Wanderwise
        </h1>
        <p className="text-sm text-ink-secondary">
          Sign in to access your role-specific workspace. Authorization is verified by the
          server.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Email Address"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@wanderwise.app"
          leftAdornment={<Mail className="h-4 w-4" />}
        />

        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          leftAdornment={<Lock className="h-4 w-4" />}
        />

        <div className="flex justify-end">
          <Link
            to="/auth/forgot-password"
            className="text-xs font-semibold text-action-primary hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-control bg-semantic-error-bg text-semantic-error px-3.5 py-2.5 text-xs font-medium space-y-1.5"
          >
            <p>{errorMsg}</p>
            {needsVerification && (
              <Link
                to={`/auth/verify-email?email=${encodeURIComponent(email.trim())}`}
                className="inline-block font-semibold underline"
              >
                Verify your email address now
              </Link>
            )}
          </div>
        )}

        <Button type="submit" fullWidth size="lg" loading={submitting}>
          Sign In
        </Button>
      </form>

      <div className="pt-4 border-t border-surface-border flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <span>
          New to Wanderwise?{' '}
          <Link to="/auth/register" className="font-semibold text-action-primary hover:underline">
            Create traveler account
          </Link>
        </span>
        <Link to="/seller/register" className="font-semibold text-ink-primary hover:underline">
          Register as Service Provider
        </Link>
      </div>
    </Card>
  );
}
