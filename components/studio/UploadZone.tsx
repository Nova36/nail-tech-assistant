'use client';

import { useId, useState } from 'react';

import type { Reference } from '@/lib/types';

type UploadZoneProps = {
  onAdd: (reference: Reference, previewUrl: string) => void;
  onError?: (reason: string, message: string) => void;
};

const MAX_BYTES = 10 * 1024 * 1024;

export function UploadZone({ onAdd, onError }: UploadZoneProps) {
  const inputId = useId();
  const [pending, setPending] = useState(false);

  async function uploadFile(file: File) {
    if (file.size > MAX_BYTES) {
      onError?.('file_too_large', 'max 10 MB');
      return;
    }

    const previewUrl = URL.createObjectURL(file);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('/api/references/upload', {
        method: 'POST',
        body: formData,
      });
      const result = (await response.json()) as
        | { ok: true; reference: Reference }
        | { ok: false; reason: string; message: string };

      if (result.ok) {
        onAdd(result.reference, previewUrl);
      } else {
        URL.revokeObjectURL(previewUrl);
        onError?.(result.reason, result.message);
      }
    } catch (error) {
      URL.revokeObjectURL(previewUrl);
      onError?.(
        'network',
        error instanceof Error ? error.message : 'upload failed'
      );
    }
  }

  async function handleFileChange(files: File[]) {
    if (files.length === 0) {
      return;
    }

    setPending(true);
    try {
      // Keep the selected order deterministic so the first successful upload
      // can become the primary reference in the wizard.
      for (const file of files) {
        await uploadFile(file);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <label
      htmlFor={inputId}
      className="flex min-h-64 cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-card px-6 py-8 text-center"
    >
      <input
        id={inputId}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/heic,image/heif"
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          void handleFileChange(files);
          event.currentTarget.value = '';
        }}
      />
      <span className="text-sm font-medium text-foreground">
        {pending ? 'Uploading…' : 'Upload reference'}
      </span>
      <span className="mt-2 text-sm text-muted-foreground">
        JPEG, PNG, HEIC, or HEIF up to 10 MB.
      </span>
    </label>
  );
}
