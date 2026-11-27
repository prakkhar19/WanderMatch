import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Me } from '@wandermatch/shared';
import { Button, ButtonLink, Card, FormError, PageHeader, useToast } from '@/components/common';
import { useAuth, useMe } from '@/features/auth/AuthContext';
import { useTitle } from '@/hooks';
import { ApiError, api, errorMessage } from '@/lib/api';
import {
  ALL_FIELDS,
  AboutSection,
  AvatarUploader,
  BudgetSection,
  InterestsSection,
  StyleSection,
  draftFromMe,
  payloadFromDraft,
  validateDraft,
  type DraftErrors,
  type ProfileDraft,
  type SectionProps,
} from './shared';

export default function ProfileEditPage() {
  useTitle('Edit profile');
  const me = useMe();
  const { setUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<ProfileDraft>(() => draftFromMe(me));
  const [errors, setErrors] = useState<DraftErrors>({});

  const save = useMutation({
    mutationFn: () => api.patch<Me>('/profiles/me', payloadFromDraft(draft, ALL_FIELDS)),
    onSuccess: (res) => {
      setUser(res.data);
      toast.success(res.message);
      navigate('/profile');
    },
    onError: (err) => {
      if (!(err instanceof ApiError)) return;
      // Map server field paths (e.g. budgetMaxMinor) back onto the form's fields.
      const map: Record<string, keyof ProfileDraft> = { budgetMinMinor: 'budgetMin', budgetMaxMinor: 'budgetMax' };
      const next: DraftErrors = {};
      for (const issue of err.errors) {
        const root = issue.path.split('.')[0] ?? '';
        const key = map[root] ?? (root as keyof ProfileDraft);
        if (key in draft) next[key] = issue.message;
      }
      setErrors(next);
    },
  });

  const set: SectionProps['set'] = (key, value) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const submit = () => {
    const found = validateDraft(draft);
    setErrors(found);
    if (Object.keys(found).length) {
      toast.error('Please fix the highlighted fields.');
      return;
    }
    save.mutate();
  };
  const section = { draft, set, errors };

  return (
    <>
      <PageHeader
        title="Edit profile"
        subtitle="Everything except your name is optional. Leave a field empty to remove it."
        back={{ to: '/profile', label: 'Back to profile' }}
      />
      <form
        noValidate
        aria-label="Edit profile"
        className="max-w-3xl space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Card className="p-6 sm:p-8">
          <h2 className="mb-6 text-lg font-semibold">About you</h2>
          <div className="mb-7 border-b border-ink-900/8 pb-7">
            <AvatarUploader />
          </div>
          <AboutSection {...section} />
        </Card>
        <Card className="p-6 sm:p-8">
          <h2 className="mb-6 text-lg font-semibold">Interests</h2>
          <InterestsSection {...section} />
        </Card>
        <Card className="p-6 sm:p-8">
          <h2 className="mb-6 text-lg font-semibold">How you travel</h2>
          <StyleSection {...section} />
        </Card>
        <Card className="p-6 sm:p-8">
          <h2 className="mb-6 text-lg font-semibold">Budget</h2>
          <BudgetSection {...section} />
        </Card>

        <FormError message={save.isError ? errorMessage(save.error) : null} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <ButtonLink to="/profile" variant="outline">
            Cancel
          </ButtonLink>
          <Button type="submit" loading={save.isPending}>
            Save changes
          </Button>
        </div>
      </form>
    </>
  );
}
