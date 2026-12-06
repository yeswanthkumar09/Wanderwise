import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, KeyRound, Lock } from 'lucide-react';
import { Badge, Button, Card, Input } from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const resetPassword = useAuthStore((s) => s.resetPassword);

  const [token, setToken] = useState(searchParams.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [completed, setCompleted] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');

    if (!token.trim()) {
      setErrorMsg('A valid password reset token is required.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters with upper, lower, and number.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Password confirmation does not match.');
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword({ token: token.trim(), newPassword });
      setCompleted(true);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card radius="lg" elevated className="p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <Badge tone="sage">Choose New Password</Badge>
        <h1 className="font-editorial text-3xl text-ink-primary">
          Set a new password
        </h1>
        <p className="text-sm text-ink-secondary">
          Resetting your password revokes all existing active sessions for your security.
        </p>
      </div>

      {completed ? (
        <div className="space-y-5">
          <div className="rounded-control bg-semantic-success-bg text-semantic-success p-4 flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
            <p className="text-sm font-medium">
              Your password has been reset successfully. Please sign in with your new
              credentials.
            </p>
          </div>
          <Link to="/auth/login">
            <Button fullWidth size="lg">
              Sign In
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="Reset Token"
            type="text"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste reset token from email"
            leftAdornment={<KeyRound className="h-4 w-4" />}
          />

          <Input
            label="New Password"
            type="password"
            autoComplete="new-password"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            leftAdornment={<Lock className="h-4 w-4" />}
            helperText="Include uppercase, lowercase, and at least one number."
          />

          <Input
            label="Confirm New Password"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repeat new password"
            leftAdornment={<Lock className="h-4 w-4" />}
          />

          {errorMsg && (
            <p
              role="alert"
              className="rounded-control bg-semantic-error-bg text-semantic-error px-3.5 py-2.5 text-xs font-medium"
            >
              {errorMsg}
            </p>
          )}

          <Button type="submit" fullWidth size="lg" loading={submitting}>
            Reset Password
          </Button>
        </form>
      )}

      <div className="pt-4 border-t border-surface-border flex items-center justify-between text-xs text-ink-secondary">
        <Link to="/auth/login" className="font-semibold text-action-primary hover:underline">
          Back to Sign In
        </Link>
        <Link to="/auth/forgot-password" className="hover:text-ink-primary">
          Request new token
        </Link>
      </div>
    </Card>
  );
}
