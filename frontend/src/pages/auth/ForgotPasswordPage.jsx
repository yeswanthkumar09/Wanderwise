import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { Badge, Button, Card, Input } from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';

export function ForgotPasswordPage() {
  const forgotPassword = useAuthStore((s) => s.forgotPassword);

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sentMessage, setSentMessage] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setSentMessage('');

    if (!email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await forgotPassword({ email: email.trim() });
      setSentMessage(res.message);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to process password recovery request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card radius="lg" elevated className="p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <Badge tone="sage">Password Recovery</Badge>
        <h1 className="font-editorial text-3xl text-ink-primary">
          Reset your password
        </h1>
        <p className="text-sm text-ink-secondary">
          Enter your account email and we will send password reset instructions if an active
          account exists.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label="Email Address"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@wanderwise.app"
          leftAdornment={<Mail className="h-4 w-4" />}
        />

        {errorMsg && (
          <p
            role="alert"
            className="rounded-control bg-semantic-error-bg text-semantic-error px-3.5 py-2.5 text-xs font-medium"
          >
            {errorMsg}
          </p>
        )}

        {sentMessage && (
          <p className="rounded-control bg-semantic-info-bg text-semantic-info px-3.5 py-2.5 text-xs font-medium">
            {sentMessage}
          </p>
        )}

        <Button type="submit" fullWidth size="lg" loading={submitting}>
          Send Reset Instructions
        </Button>
      </form>

      <div className="pt-4 border-t border-surface-border flex items-center justify-between text-xs text-ink-secondary">
        <Link to="/auth/login" className="font-semibold text-action-primary hover:underline">
          Back to Sign In
        </Link>
        <Link to="/auth/reset-password" className="hover:text-ink-primary">
          Already have a reset token?
        </Link>
      </div>
    </Card>
  );
}
