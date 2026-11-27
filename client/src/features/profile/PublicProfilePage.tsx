import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Ban, CalendarDays, Eye, Flag, Languages, Lock, MapPin, Pencil, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { INTEREST_LABELS, TRAVEL_STYLE_LABELS, type PublicUser } from '@wandermatch/shared';
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  ConfirmDialog,
  ErrorState,
  Notice,
  PageHeader,
  Skeleton,
  useToast,
} from '@/components/common';
import { useMe } from '@/features/auth/AuthContext';
import { ReportDialog } from '@/features/safety/ReportDialog';
import { useTitle } from '@/hooks';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { qk } from '@/lib/queryClient';

type Profile = PublicUser & { blockedByMe: boolean };

function ProfileSkeleton() {
  return (
    <Card className="max-w-3xl p-8" role="status" aria-label="Loading profile">
      <div className="flex items-center gap-5">
        <Skeleton className="size-24 rounded-full" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
      <Skeleton className="mt-8 h-20" />
      <Skeleton className="mt-6 h-10 w-2/3" />
    </Card>
  );
}

export default function PublicProfilePage() {
  const { userId = '' } = useParams();
  const me = useMe();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reporting, setReporting] = useState(false);
  const isMe = userId === me.id;

  const query = useQuery({
    queryKey: qk.profile(userId),
    queryFn: () => api.get<Profile>(`/users/${userId}`),
    enabled: Boolean(userId),
  });
  const profile = query.data;
  useTitle(profile ? profile.name : 'Traveller profile');

  const refreshRelated = () => {
    void queryClient.invalidateQueries({ queryKey: qk.profile(userId) });
    void queryClient.invalidateQueries({ queryKey: qk.blocked });
    // Blocking ends matches and hides trips, so anything listing them is now stale.
    for (const key of ['matches', 'match', 'conversations', 'requests', 'discover', 'dashboard', 'saved'])
      void queryClient.invalidateQueries({ queryKey: [key] });
  };
  const block = useMutation({
    mutationFn: () => api.post(`/users/${userId}/block`),
    onSuccess: (res) => {
      toast.success(res.message);
      setConfirmBlock(false);
      refreshRelated();
    },
    onError: (e) => toast.error(e),
  });
  const unblock = useMutation({
    mutationFn: () => api.delete(`/users/${userId}/block`),
    onSuccess: (res) => {
      toast.success(res.message);
      refreshRelated();
    },
    onError: (e) => toast.error(e),
  });

  if (query.isLoading) return <ProfileSkeleton />;
  if (query.isError || !profile)
    return (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} title="This profile is not available" />
    );

  const location = [profile.city, profile.country].filter(Boolean).join(', ');
  const firstName = profile.name.split(' ')[0];

  return (
    <>
      <PageHeader
        title={isMe ? 'Your public profile' : profile.name}
        subtitle={isMe ? 'A preview of your full profile. Who can see it depends on your privacy settings.' : undefined}
        actions={
          isMe ? (
            <ButtonLink to="/profile/edit" leftIcon={<Pencil className="size-4" aria-hidden />}>
              Edit profile
            </ButtonLink>
          ) : (
            <>
              <Button
                variant="outline"
                leftIcon={<Flag className="size-4" aria-hidden />}
                onClick={() => setReporting(true)}
              >
                Report
              </Button>
              {profile.blockedByMe ? (
                <Button
                  variant="outline"
                  loading={unblock.isPending}
                  leftIcon={<ShieldOff className="size-4" aria-hidden />}
                  onClick={() => unblock.mutate()}
                >
                  Unblock
                </Button>
              ) : (
                <Button
                  variant="danger"
                  leftIcon={<Ban className="size-4" aria-hidden />}
                  onClick={() => setConfirmBlock(true)}
                >
                  Block
                </Button>
              )}
            </>
          )
        }
      />

      <div className="max-w-3xl space-y-6">
        {isMe && (
          <Notice tone="brand" icon={Eye}>
            Your email address and date of birth are never part of this page. Before a mutual match, Unknown Duo shows
            only your first name.
          </Notice>
        )}
        {profile.blockedByMe && (
          <Notice tone="warning" icon={Ban} title={`You have blocked ${firstName}`}>
            You will not be matched with each other and cannot exchange messages. They have not been told.
          </Notice>
        )}

        <Card className="p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <Avatar user={profile} size="xl" />
            <div className="min-w-0">
              <h2 className="truncate font-display text-3xl font-semibold">
                {profile.name}
                {profile.age !== undefined && (
                  <span className="ml-2 font-sans text-xl font-normal text-ink-500">{profile.age}</span>
                )}
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {profile.emailVerified && (
                  <Badge tone="success" icon={BadgeCheck}>
                    Email verified
                  </Badge>
                )}
                {profile.travelStyle && <Badge tone="brand">{TRAVEL_STYLE_LABELS[profile.travelStyle]}</Badge>}
                {profile.limited && (
                  <Badge tone="neutral" icon={Lock}>
                    Limited profile
                  </Badge>
                )}
              </div>
            </div>
          </div>

          {profile.limited ? (
            <div className="mt-7 flex items-start gap-3 rounded-2xl bg-ink-50 p-5 text-sm leading-6 text-ink-700">
              <Lock className="mt-0.5 size-5 shrink-0 text-ink-500" aria-hidden />
              <p>
                {firstName} shares their full profile only with people they are travelling or matched with. You are
                seeing the basics.
              </p>
            </div>
          ) : (
            <>
              <p className="mt-6 leading-7 whitespace-pre-line text-ink-700">
                {profile.bio || (
                  <span className="text-ink-400">
                    {isMe ? 'You have not written a bio yet.' : `${firstName} has not written a bio yet.`}
                  </span>
                )}
              </p>
              <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-600">
                {location && (
                  <li className="flex items-center gap-1.5">
                    <MapPin className="size-4" aria-hidden />
                    {location}
                  </li>
                )}
                {(profile.languages?.length ?? 0) > 0 && (
                  <li className="flex items-center gap-1.5">
                    <Languages className="size-4" aria-hidden />
                    {profile.languages!.join(', ')}
                  </li>
                )}
                {profile.memberSince && (
                  <li className="flex items-center gap-1.5">
                    <CalendarDays className="size-4" aria-hidden />
                    Member since {formatDate(profile.memberSince, { month: 'long', year: 'numeric' })}
                  </li>
                )}
              </ul>

              <h3 className="mt-8 text-sm font-semibold text-ink-800">Interests</h3>
              {(profile.interests?.length ?? 0) > 0 ? (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {profile.interests!.map((i) => (
                    <li key={i}>
                      <Badge tone="brand" className="px-3 py-1 text-sm">
                        {INTEREST_LABELS[i]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-ink-500">No interests shared yet.</p>
              )}
            </>
          )}
        </Card>

        {!isMe && (
          <p className="text-xs leading-5 text-ink-500">
            WanderMatch confirms email addresses only. It cannot verify a traveller’s identity — meet in public first
            and read the safety centre before making plans.
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirmBlock}
        onClose={() => setConfirmBlock(false)}
        onConfirm={() => block.mutate()}
        loading={block.isPending}
        title={`Block ${firstName}?`}
        description="Any match between you ends immediately and its chat closes. You will not be matched again and will not see each other’s profiles or public trips. They are not notified."
        confirmLabel="Block traveller"
      />
      <ReportDialog open={reporting} onClose={() => setReporting(false)} targetType="USER" targetId={userId} />
    </>
  );
}
