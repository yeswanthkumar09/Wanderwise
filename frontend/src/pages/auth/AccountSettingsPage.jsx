import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Input, ThemeToggle } from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';

/**
 * Shared role-safe Account & Security Settings view rendered inside CustomerLayout, SellerLayout, or AdminLayout.
 */
export function AccountSettingsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const changePassword = useAuthStore((s) => s.changePassword);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleChangePassword = async (event) => {
    event.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!currentPassword || newPassword.length < 8) {
      setErrorMsg('Enter your current password and a valid new password (8+ characters).');
      return;
    }

    setSubmitting(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setSuccessMsg('Password changed. Signing out of active sessions...');
      navigate('/auth/login', { replace: true });
    } catch (error) {
      setErrorMsg(error.message || 'Unable to change password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-content">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-secondary">
            Account &amp; Security
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl text-ink-primary mt-1">
            Preferences &amp; Password Management
          </h2>
        </div>
        {user && <Badge tone="sage">Role: {user.role}</Badge>}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card radius="md">
          <CardHeader
            title="Appearance & Session Info"
            subtitle="Theme preference persists locally without storing sensitive tokens"
          />
          <CardBody className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-medium text-ink-primary">Theme Mode</span>
              <ThemeToggle />
            </div>

            {user && (
              <div className="pt-4 border-t border-surface-border space-y-2 text-sm">
                <p>
                  <span className="text-ink-secondary">Signed in as:</span>{' '}
                  <strong className="text-ink-primary">{user.name}</strong>
                </p>
                <p>
                  <span className="text-ink-secondary">Email:</span>{' '}
                  <span className="text-ink-primary">{user.email}</span>
                </p>
                <p>
                  <span className="text-ink-secondary">Email Verified:</span>{' '}
                  <Badge tone={user.emailVerified ? 'success' : 'warning'}>
                    {user.emailVerified ? 'Verified' : 'Pending'}
                  </Badge>
                </p>
              </div>
            )}
          </CardBody>
        </Card>

        <Card radius="md">
          <CardHeader
            title="Change Password"
            subtitle="Updating your password revokes active refresh sessions"
          />
          <CardBody>
            <form onSubmit={handleChangePassword} className="space-y-4" noValidate>
              <Input
                label="Current Password"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                leftAdornment={<Lock className="h-4 w-4" />}
              />

              <Input
                label="New Password"
                type="password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                helperText="Minimum 8 characters with uppercase, lowercase, and a number."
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

              {successMsg && (
                <p className="rounded-control bg-semantic-success-bg text-semantic-success px-3.5 py-2.5 text-xs font-medium">
                  {successMsg}
                </p>
              )}

              <Button type="submit" loading={submitting}>
                Update Password
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
