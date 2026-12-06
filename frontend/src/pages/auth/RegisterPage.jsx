import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Briefcase, Lock, Mail, User } from 'lucide-react';
import { Badge, Button, Card, Input } from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';

export function RegisterPage({ accountType = 'CUSTOMER' }) {
  const navigate = useNavigate();
  const registerCustomer = useAuthStore((s) => s.registerCustomer);
  const registerSeller = useAuthStore((s) => s.registerSeller);

  const isSeller = accountType === 'SELLER';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setFieldErrors({});

    const nextErrors = {};
    if (name.trim().length < 2) nextErrors.name = 'Name must be at least 2 characters.';
    if (!email.includes('@')) nextErrors.email = 'Please enter a valid email address.';
    if (password.length < 8) {
      nextErrors.password =
        'Password must be at least 8 characters with upper, lowercase, and a number.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const action = isSeller ? registerSeller : registerCustomer;
      await action({
        name: name.trim(),
        email: email.trim(),
        password,
      });

      navigate(`/auth/verify-email?email=${encodeURIComponent(email.trim())}`, {
        replace: true,
      });
    } catch (error) {
      if (Array.isArray(error.details)) {
        const mapped = {};
        for (const item of error.details) {
          if (item.field) mapped[item.field] = item.message;
        }
        setFieldErrors(mapped);
      }
      setErrorMsg(error.message || 'Unable to complete registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card radius="lg" elevated className="p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <Badge tone={isSeller ? 'accent' : 'sage'}>
          {isSeller ? 'Travel Service Provider Request' : 'Traveler Registration'}
        </Badge>
        <h1 className="font-editorial text-3xl text-ink-primary">
          {isSeller ? 'Register as a Travel Provider' : 'Create your Wanderwise account'}
        </h1>
        <p className="text-sm text-ink-secondary">
          {isSeller
            ? 'Provider accounts start in pending verification status and require administrator approval before publishing listings.'
            : 'Plan journeys, track budgets transparently, and collaborate with travel companions.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          label={isSeller ? 'Business or Provider Name' : 'Full Name'}
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={isSeller ? 'Alpine Ridge Expeditions' : 'Maya Lin'}
          leftAdornment={isSeller ? <Briefcase className="h-4 w-4" /> : <User className="h-4 w-4" />}
          error={fieldErrors.name}
        />

        <Input
          label="Email Address"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@wanderwise.app"
          leftAdornment={<Mail className="h-4 w-4" />}
          error={fieldErrors.email}
        />

        <Input
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
          leftAdornment={<Lock className="h-4 w-4" />}
          helperText="Must include uppercase, lowercase, and at least one number."
          error={fieldErrors.password}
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
          {isSeller ? 'Submit Provider Registration' : 'Create Traveler Account'}
        </Button>
      </form>

      <div className="pt-4 border-t border-surface-border flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <span>
          Already have an account?{' '}
          <Link to="/auth/login" className="font-semibold text-action-primary hover:underline">
            Sign in
          </Link>
        </span>
        {isSeller ? (
          <Link to="/auth/register" className="font-semibold text-ink-primary hover:underline">
            Register as Traveler instead
          </Link>
        ) : (
          <Link to="/seller/register" className="font-semibold text-ink-primary hover:underline">
            Register as Service Provider
          </Link>
        )}
      </div>
    </Card>
  );
}
