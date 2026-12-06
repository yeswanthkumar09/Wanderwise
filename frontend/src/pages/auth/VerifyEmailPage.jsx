import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Mail, ShieldCheck } from 'lucide-react';
import { Badge, Button, Card, Input } from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const verifyEmail = useAuthStore((s) => s.verifyEmail);
  const resendVerification = useAuthStore((s) => s.resendVerification);

  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [verified, setVerified] = useState(false);

  const handleVerify = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    if (!email.trim() || !/^\d{6}$/.test(code.trim())) {
      setErrorMsg('Enter your account email and the 6-digit numeric verification code.');
      return;
    }

    setSubmitting(true);
    try {
      await verifyEmail({ email: email.trim(), code: code.trim() });
      setVerified(true);
      setInfoMsg('Your email address is verified. You can now sign in.');
    } catch (error) {
      setErrorMsg(error.message || 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim()) {
      setErrorMsg('Enter your email address first to request a new verification code.');
      return;
    }

    setResending(true);
    try {
      const res = await resendVerification({ email: email.trim() });
      setInfoMsg(res.message);
    } catch (error) {
      setErrorMsg(error.message || 'Unable to resend verification code.');
    } finally {
      setResending(false);
    }
  };

  return (
    <Card radius="lg" elevated className="p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <Badge tone="sage">Email Verification</Badge>
        <h1 className="font-editorial text-3xl text-ink-primary">
          Verify your email address
        </h1>
        <p className="text-sm text-ink-secondary">
          Enter the 6-digit verification code sent to your inbox. Codes expire after 15
          minutes.
        </p>
      </div>

      {verified ? (
        <div className="space-y-5">
          <div className="rounded-control bg-semantic-success-bg text-semantic-success p-4 flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
            <div className="text-sm font-medium">{infoMsg}</div>
          </div>
          <Button fullWidth size="lg" onClick={() => navigate('/auth/login')}>
            Continue to Sign In
          </Button>
        </div>
      ) : (
        <form onSubmit={handleVerify} className="space-y-4" noValidate>
          <Input
            label="Email Address"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@wanderwise.app"
            leftAdornment={<Mail className="h-4 w-4" />}
          />

          <Input
            label="6-Digit Verification Code"
            type="text"
            inputMode="numeric"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="123456"
            leftAdornment={<ShieldCheck className="h-4 w-4" />}
          />

          {errorMsg && (
            <p
              role="alert"
              className="rounded-control bg-semantic-error-bg text-semantic-error px-3.5 py-2.5 text-xs font-medium"
            >
              {errorMsg}
            </p>
          )}

          {infoMsg && (
            <p className="rounded-control bg-semantic-info-bg text-semantic-info px-3.5 py-2.5 text-xs font-medium">
              {infoMsg}
            </p>
          )}

          <Button type="submit" fullWidth size="lg" loading={submitting}>
            Verify Email
          </Button>

          <Button
            type="button"
            variant="secondary"
            fullWidth
            loading={resending}
            onClick={handleResend}
          >
            Resend Verification Code
          </Button>
        </form>
      )}

      <div className="pt-4 border-t border-surface-border flex items-center justify-between text-xs text-ink-secondary">
        <Link to="/auth/login" className="font-semibold text-action-primary hover:underline">
          Back to Sign In
        </Link>
        <Link to="/" className="hover:text-ink-primary">
          Return Home
        </Link>
      </div>
    </Card>
  );
}
