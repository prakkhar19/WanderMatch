import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { LIMITS, registerSchema, type RegisterInput } from '@wandermatch/shared';
import { Button, FormError, useToast } from '@/components/common';
import { Checkbox, TextField } from '@/components/forms';
import { useTitle } from '@/hooks';
import { ApiError, errorMessage } from '@/lib/api';
import { todayISO } from '@/lib/format';
import { IMAGES } from '@/lib/images';
import { useAuth } from './AuthContext';
import { AuthShell, PasswordField } from './AuthShell';

/** Same rules as the API; the checkbox starts unticked, so the form accepts a boolean and insists on true. */
const formSchema = registerSchema.extend({
  acceptTerms: z.boolean().refine((v) => v === true, 'You must accept the Terms and Privacy Policy'),
});

export default function RegisterPage() {
  useTitle('Create your account');
  const { register: signUp } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '', email: '', password: '', dateOfBirth: '', acceptTerms: false },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const { message } = await signUp(values as RegisterInput);
      toast.success(message);
      navigate('/onboarding', { replace: true });
    } catch (err) {
      // Show field-level problems reported by the server next to the right input.
      if (err instanceof ApiError) {
        for (const issue of err.errors) {
          if (issue.path in values) form.setError(issue.path as keyof typeof values, { message: issue.message });
        }
        if (err.code === 'EMAIL_TAKEN') form.setError('email', { message: err.message });
      }
      setFormError(errorMessage(err));
    }
  });

  return (
    <AuthShell
      title="Create your account"
      subtitle="Free to join. Set up your traveller profile in a couple of minutes."
      image={IMAGES.hikers}
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand-700 underline underline-offset-2">
            Log in
          </Link>
        </>
      }
    >
      <form noValidate onSubmit={onSubmit} className="space-y-5" aria-label="Create account">
        <TextField label="Full name" autoComplete="name" error={errors.name?.message} {...form.register('name')} />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          error={errors.email?.message}
          {...form.register('email')}
        />
        <PasswordField
          label="Password"
          autoComplete="new-password"
          error={errors.password?.message}
          hint={`At least ${LIMITS.passwordMin} characters, with a letter and a number.`}
          {...form.register('password')}
        />
        <TextField
          label="Date of birth"
          type="date"
          autoComplete="bday"
          max={todayISO()}
          error={errors.dateOfBirth?.message}
          hint={`You must be ${LIMITS.minAge} or older. Your date of birth is never shown to other travellers.`}
          {...form.register('dateOfBirth')}
        />
        <Checkbox
          error={errors.acceptTerms?.message}
          label={
            <>
              I agree to the{' '}
              <Link to="/terms" target="_blank" className="font-semibold text-brand-700 underline underline-offset-2">
                Terms of use
              </Link>{' '}
              and{' '}
              <Link to="/privacy" target="_blank" className="font-semibold text-brand-700 underline underline-offset-2">
                Privacy policy
              </Link>
              , and I understand WanderMatch cannot verify other travellers.
            </>
          }
          {...form.register('acceptTerms')}
        />
        <FormError message={formError} />
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>
    </AuthShell>
  );
}
