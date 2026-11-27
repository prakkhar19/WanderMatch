import { useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  LogOut,
  Sparkles,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import type { Me } from '@wandermatch/shared';
import { Button, Card, FormError, useToast } from '@/components/common';
import { Logo } from '@/components/layout/Logo';
import { useAuth, useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/format';
import {
  ABOUT_FIELDS,
  AboutSection,
  AvatarUploader,
  BUDGET_FIELDS,
  BudgetSection,
  INTEREST_FIELDS,
  InterestsSection,
  STYLE_FIELDS,
  StyleSection,
  draftFromMe,
  payloadFromDraft,
  validateDraft,
  type DraftErrors,
  type ProfileDraft,
  type SectionProps,
} from './shared';

interface Step {
  id: string;
  title: string;
  intro: string;
  icon: LucideIcon;
  fields: (keyof ProfileDraft)[];
  Section: (props: SectionProps) => React.ReactNode;
}

const STEPS: Step[] = [
  {
    id: 'about',
    title: 'About you',
    intro: 'The basics other travellers see. Only your name is required.',
    icon: UserRound,
    fields: ABOUT_FIELDS,
    Section: AboutSection,
  },
  {
    id: 'interests',
    title: 'What you love',
    intro: 'Your interests power destination recommendations and Unknown Duo matching.',
    icon: Compass,
    fields: INTEREST_FIELDS,
    Section: InterestsSection,
  },
  {
    id: 'style',
    title: 'How you travel',
    intro: 'All optional — share as much or as little as you like.',
    icon: Sparkles,
    fields: STYLE_FIELDS,
    Section: StyleSection,
  },
  {
    id: 'budget',
    title: 'Budget',
    intro: 'A typical range helps set expectations. You can skip this.',
    icon: Wallet,
    fields: BUDGET_FIELDS,
    Section: BudgetSection,
  },
];

export default function OnboardingPage() {
  useTitle('Set up your profile');
  const me = useMe();
  const { setUser, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFromMe(me));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [finished, setFinished] = useState(false);
  const step = STEPS[index]!;
  const last = index === STEPS.length - 1;

  const save = useMutation({
    mutationFn: (opts: { skip: boolean }) => {
      // Skipping a step saves nothing from it; finishing always marks onboarding complete.
      const body = opts.skip ? {} : payloadFromDraft(draft, step.fields);
      return api.patch<Me>('/profiles/me', { ...body, ...(last ? { completeOnboarding: true } : {}) });
    },
    onSuccess: (res) => {
      if (last) {
        setFinished(true);
        setUser(res.data);
        toast.success('Your profile is ready. Welcome to WanderMatch!');
        navigate('/dashboard', { replace: true });
      } else {
        setUser(res.data);
        setIndex((i) => i + 1);
        window.scrollTo({ top: 0 });
      }
    },
  });

  if (me.onboardingCompleted && !finished && !save.isPending) return <Navigate to="/dashboard" replace />;

  const set: SectionProps['set'] = (key, value) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const next = () => {
    const found = validateDraft(draft, step.fields);
    setErrors(found);
    if (Object.keys(found).length) return;
    save.mutate({ skip: false });
  };
  const skip = () => {
    setErrors({});
    // The name step cannot be skipped into an invalid name, so only later steps offer "skip".
    save.mutate({ skip: true });
  };

  return (
    <div className="min-h-dvh bg-sand-50">
      <header className="border-b border-ink-900/8 bg-sand-50/90">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Logo to="/onboarding" />
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<LogOut className="size-4" aria-hidden />}
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            Log out
          </Button>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <p className="text-sm font-bold tracking-widest text-brand-700 uppercase">Welcome, {me.name.split(' ')[0]}</p>
        <h1 className="mt-2 font-display text-4xl font-bold">Let’s set up your traveller profile</h1>

        <nav aria-label="Onboarding progress" className="mt-8">
          <ol className="grid grid-cols-4 gap-2">
            {STEPS.map((s, i) => {
              const done = i < index;
              const current = i === index;
              return (
                <li key={s.id} aria-current={current ? 'step' : undefined}>
                  <div
                    className={cn(
                      'h-1.5 rounded-full transition-colors',
                      done || current ? 'bg-brand-600' : 'bg-ink-200',
                    )}
                  />
                  <div className="mt-2.5 flex items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                        done
                          ? 'bg-brand-600 text-white'
                          : current
                            ? 'bg-ink-900 text-white'
                            : 'bg-ink-100 text-ink-500',
                      )}
                    >
                      {done ? <Check className="size-3.5" aria-hidden /> : i + 1}
                    </span>
                    <span
                      className={cn(
                        'hidden truncate text-sm font-semibold sm:block',
                        current ? 'text-ink-950' : 'text-ink-500',
                      )}
                    >
                      {s.title}
                    </span>
                    {done && <span className="sr-only">completed</span>}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-sm text-ink-600 sm:hidden" aria-hidden>
            Step {index + 1} of {STEPS.length}: {step.title}
          </p>
        </nav>

        <Card className="mt-7 animate-rise p-6 sm:p-9" key={step.id}>
          <div className="flex items-start gap-4">
            <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0a84ff] to-[#5e5ce6] text-white">
              <step.icon className="size-6" aria-hidden />
            </span>
            <div>
              <h2 className="text-2xl font-semibold">{step.title}</h2>
              <p className="mt-1 text-ink-600">{step.intro}</p>
            </div>
          </div>

          <form
            noValidate
            className="mt-8"
            aria-label={step.title}
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            {index === 0 && (
              <div className="mb-7 border-b border-ink-900/8 pb-7">
                <AvatarUploader />
              </div>
            )}
            <step.Section draft={draft} set={set} errors={errors} />

            <div className="mt-7">
              <FormError message={save.isError ? errorMessage(save.error) : null} />
            </div>

            <div className="mt-8 flex flex-col-reverse gap-3 border-t border-ink-900/8 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <Button
                variant="ghost"
                disabled={index === 0 || save.isPending}
                leftIcon={<ArrowLeft className="size-4" aria-hidden />}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                Back
              </Button>
              <div className="flex flex-col-reverse gap-3 sm:flex-row">
                {index > 0 && (
                  <Button variant="outline" disabled={save.isPending} onClick={skip}>
                    {last ? 'Skip and finish' : 'Skip for now'}
                  </Button>
                )}
                <Button type="submit" loading={save.isPending}>
                  {last ? 'Finish setup' : 'Save and continue'}
                  {!last && <ArrowRight className="size-4" aria-hidden />}
                </Button>
              </div>
            </div>
          </form>
        </Card>
        <p className="mt-5 text-center text-xs text-ink-500">
          You can change any of this later from your profile. Your email and date of birth are never shown to other
          travellers.
        </p>
      </main>
    </div>
  );
}
