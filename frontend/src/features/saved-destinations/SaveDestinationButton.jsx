import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { Button } from '@/components/ui';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  checkSavedStatus,
  removeSavedDestination,
  saveDestination,
} from './savedDestinations.api';

/**
 * Reusable Save / Unsave destination control for Customers.
 */
export function SaveDestinationButton({
  destinationId,
  initialSaved = null,
  onSavedChange = null,
  size = 'md',
}) {
  const navigate = useNavigate();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);

  const isCustomer = status === 'authenticated' && user?.role === 'CUSTOMER';
  const [saved, setSaved] = useState(Boolean(initialSaved));
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!isCustomer || !destinationId || initialSaved !== null) return undefined;

    checkSavedStatus(destinationId)
      .then((res) => {
        if (!cancelled) setSaved(Boolean(res.data?.saved));
      })
      .catch(() => {
        // Non-fatal status lookup error
      });

    return () => {
      cancelled = true;
    };
  }, [isCustomer, destinationId, initialSaved]);

  if (status === 'authenticated' && user?.role !== 'CUSTOMER') {
    return null;
  }

  const handleToggle = async () => {
    if (!isCustomer) {
      navigate('/auth/login');
      return;
    }

    setErrorMsg('');
    setLoading(true);
    try {
      if (saved) {
        await removeSavedDestination(destinationId);
        setSaved(false);
        onSavedChange?.(false);
      } else {
        await saveDestination(destinationId);
        setSaved(true);
        onSavedChange?.(true);
      }
    } catch (error) {
      setErrorMsg(error.message || 'Unable to update saved destination.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <Button
        variant={saved ? 'soft' : 'secondary'}
        size={size}
        loading={loading}
        onClick={handleToggle}
        leftIcon={
          saved ? (
            <BookmarkCheck className="h-4 w-4 text-action-primary" />
          ) : (
            <Bookmark className="h-4 w-4" />
          )
        }
      >
        {saved ? 'Saved' : 'Save Destination'}
      </Button>
      {errorMsg && (
        <span role="alert" className="text-xs text-semantic-error font-medium">
          {errorMsg}
        </span>
      )}
    </div>
  );
}
