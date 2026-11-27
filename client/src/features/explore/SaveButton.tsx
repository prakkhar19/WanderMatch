import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, useToast } from '@/components/common';
import { api } from '@/lib/api';
import { cn } from '@/lib/format';

/** Save / unsave a trip or destination. Reflects the change immediately and rolls back on failure. */
export function SaveButton({
  kind,
  id,
  saved,
  name,
  variant = 'icon',
}: {
  kind: 'TRIP' | 'DESTINATION';
  id: string;
  saved: boolean;
  name: string;
  variant?: 'icon' | 'button';
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [on, setOn] = useState(saved);
  useEffect(() => setOn(saved), [saved]);

  const mutation = useMutation({
    mutationFn: (next: boolean) => {
      const path = `/${kind === 'TRIP' ? 'trips' : 'destinations'}/${id}/save`;
      return next ? api.post(path) : api.delete(path);
    },
    onMutate: (next) => setOn(next),
    onError: (err, next) => {
      setOn(!next);
      toast.error(err);
    },
    onSuccess: (res) => {
      toast.success(res.message);
      for (const key of ['saved', 'discover', 'destinations', 'destination', 'trip', 'dashboard'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const label = on ? `Remove ${name} from saved` : `Save ${name}`;
  const Icon = on ? BookmarkCheck : Bookmark;

  if (variant === 'button') {
    return (
      <Button
        variant="outline"
        aria-pressed={on}
        disabled={mutation.isPending}
        onClick={() => mutation.mutate(!on)}
        leftIcon={<Icon className={cn('size-4', on && 'text-brand-700')} aria-hidden />}
      >
        {on ? 'Saved' : 'Save'}
      </Button>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={mutation.isPending}
      onClick={() => mutation.mutate(!on)}
      className={cn(
        'inline-flex size-10 items-center justify-center rounded-full shadow-card backdrop-blur transition',
        on
          ? 'bg-brand-600 text-white hover:bg-brand-700'
          : 'bg-white/90 text-ink-700 hover:bg-white hover:text-brand-700',
      )}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}
