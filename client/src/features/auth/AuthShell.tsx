import { Eye, EyeOff, Inbox } from 'lucide-react';
import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { IconButton, Notice, SafeImage } from '@/components/common';
import { TextField } from '@/components/forms';
import { API_ORIGIN } from '@/lib/api';
import { IMAGES } from '@/lib/images';

/** Two-column frame shared by the sign-in, sign-up and password pages. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  image = IMAGES.solo,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  image?: { src: string; alt: string };
}) {
  return (
    <div className="container-page grid items-stretch gap-10 py-10 lg:grid-cols-2 lg:py-16">
      <div className="mx-auto flex w-full max-w-md flex-col justify-center">
        <h1 className="font-display text-5xl leading-[1.02] font-bold sm:text-6xl">{title}</h1>
        {subtitle && <p className="mt-3 leading-7 text-ink-600">{subtitle}</p>}
        <div className="mt-8">{children}</div>
        {footer && <div className="mt-7 text-sm text-ink-600">{footer}</div>}
      </div>
      <div className="relative hidden overflow-hidden rounded-[2.5rem] lg:block">
        <SafeImage
          src={image.src}
          alt={image.alt}
          className="absolute inset-0 size-full"
          imgClassName="animate-kenburns"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950/80 via-ink-950/10 to-transparent" aria-hidden />
        <blockquote className="absolute inset-x-0 bottom-0 p-9">
          <p className="font-display text-4xl leading-[1.02] font-bold text-white">
            Plan solo. Explore together. Discover your next travel buddy.
          </p>
        </blockquote>
      </div>
    </div>
  );
}

/** Password input with an accessible show/hide toggle. */
export const PasswordField = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & {
    label: string;
    error?: string | undefined;
    hint?: ReactNode;
  }
>(function PasswordField(props, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      ref={ref}
      type={visible ? 'text' : 'password'}
      trailing={
        <IconButton
          label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
          className="size-9"
        >
          {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        </IconButton>
      }
      {...props}
    />
  );
});

export const DEV_OUTBOX_URL = `${API_ORIGIN}/api/dev/outbox`;

/** Honest pointer to the development mailbox when this environment does not send email. */
export function DevMailboxNotice({ what = 'the link' }: { what?: string }) {
  return (
    <Notice tone="warning" icon={Inbox} title="Email is not configured in this environment">
      Nothing was actually emailed. Open the{' '}
      <a href={DEV_OUTBOX_URL} target="_blank" rel="noreferrer" className="font-semibold underline">
        development mailbox
      </a>{' '}
      to find {what}.
    </Notice>
  );
}
