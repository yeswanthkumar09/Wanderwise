import { useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from 'lucide-react';
import { Button } from './Button';
import { Input } from './Input';
import { TravelImage } from './TravelImage';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function validateImageFileClient(file) {
  if (!file) return 'Please select an image file.';
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return 'Only JPEG, PNG, and WebP images are supported.';
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return 'Image file size must not exceed 5 MB.';
  }
  return '';
}

/**
 * Reusable media uploader, preview, alt-text/caption editor, reorder, and removal control.
 */
export function MediaGalleryManager({
  label = 'Images',
  items = [],
  onChange,
  onUploadFile,
  maxItems = 12,
  single = false,
  disabled = false,
  helperText = 'JPEG, PNG, or WebP up to 5 MB.',
}) {
  const [uploading, setUploading] = useState(false);
  const [localError, setLocalError] = useState('');

  const list = single ? (items ? [items] : []) : Array.isArray(items) ? items : [];

  const handleFileSelect = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const errMsg = validateImageFileClient(file);
    if (errMsg) {
      setLocalError(errMsg);
      return;
    }

    setLocalError('');
    setUploading(true);
    try {
      const uploaded = await onUploadFile(file);
      if (!uploaded) return;
      const item = {
        assetId: uploaded.assetId,
        publicId: uploaded.publicId,
        url: uploaded.url,
        altText: uploaded.altText || file.name.replace(/\.[^/.]+$/, ''),
        caption: uploaded.caption || '',
        sourceType: uploaded.sourceType || '',
        attribution: uploaded.attribution || '',
        license: uploaded.license || '',
        verificationStatus: uploaded.verificationStatus || 'UNVERIFIED',
        order: single ? 0 : list.length,
      };
      if (single) {
        onChange(item);
      } else {
        onChange([...list, item].map((m, idx) => ({ ...m, order: idx })));
      }
    } catch (error) {
      setLocalError(error?.message || 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const updateItem = (idx, patch) => {
    if (single) {
      onChange({ ...list[0], ...patch });
      return;
    }
    onChange(list.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const moveItem = (idx, dir) => {
    if (single) return;
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next.map((m, i) => ({ ...m, order: i })));
  };

  const removeItem = (idx) => {
    if (single) {
      onChange(null);
      return;
    }
    onChange(list.filter((_, i) => i !== idx).map((m, i) => ({ ...m, order: i })));
  };

  const canUpload = !disabled && !uploading && (single ? list.length === 0 : list.length < maxItems);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-sm font-medium text-ink-primary">{label}</span>
          {helperText && <p className="text-xs text-ink-secondary">{helperText}</p>}
        </div>
        <label
          className={`inline-flex items-center gap-2 rounded-control border border-surface-border bg-surface-elevated px-3.5 py-2 text-xs font-semibold text-ink-primary transition-colors ${
            canUpload ? 'cursor-pointer hover:bg-surface-soft' : 'opacity-50 pointer-events-none'
          }`}
        >
          <ImagePlus className="h-4 w-4 text-action-primary" />
          <span>
            {uploading ? 'Uploading...' : single && list.length > 0 ? 'Replace Photo' : 'Upload Photo'}
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={!canUpload}
            onChange={handleFileSelect}
            className="sr-only"
          />
        </label>
      </div>

      {localError && (
        <p role="alert" className="text-xs font-medium text-semantic-error">
          {localError}
        </p>
      )}

      {list.length > 0 && (
        <div className={single ? 'max-w-md space-y-3' : 'grid gap-3 sm:grid-cols-2'}>
          {list.map((img, idx) => (
            <div
              key={`${img.publicId || img.url}-${idx}`}
              className="rounded-card-sm border border-surface-border bg-surface-card overflow-hidden"
            >
              <TravelImage
                src={img.url}
                alt={img.altText || 'Uploaded travel preview'}
                aspect="video"
              />
              <div className="p-3 space-y-2.5">
                <Input
                  label="Alt text (accessibility)"
                  value={img.altText || ''}
                  onChange={(e) => updateItem(idx, { altText: e.target.value })}
                  placeholder="Describe what the photo depicts"
                />
                <Input
                  label="Caption (optional)"
                  value={img.caption || ''}
                  onChange={(e) => updateItem(idx, { caption: e.target.value })}
                  placeholder="Optional editorial caption"
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  {!single ? (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="soft"
                        aria-label={`Move image ${idx + 1} left`}
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="soft"
                        aria-label={`Move image ${idx + 1} right`}
                        disabled={idx === list.length - 1}
                        onClick={() => moveItem(idx, 1)}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-ink-secondary">Primary cover</span>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label="Remove image"
                    className="text-semantic-error"
                    leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                    onClick={() => removeItem(idx)}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
