import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason, type ReportTarget } from '@wandermatch/shared';
import { Button, FormError, Modal, useToast } from '@/components/common';
import { SelectField, TextAreaField, optionsFrom } from '@/components/forms';
import { api, errorMessage } from '@/lib/api';

const NOUN: Record<ReportTarget, string> = { USER: 'traveller', TRIP: 'trip', MATCH: 'match', MESSAGE: 'message' };

/** Shared report flow for users, trips, matches and messages. */
export function ReportDialog({
  open,
  onClose,
  targetType,
  targetId,
}: {
  open: boolean;
  onClose: () => void;
  targetType: ReportTarget;
  targetId: string;
}) {
  const toast = useToast();
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [description, setDescription] = useState('');
  const mutation = useMutation({
    mutationFn: () => api.post('/reports', { targetType, targetId, reason, description }),
    onSuccess: (res) => {
      toast.success(res.message);
      setReason('');
      setDescription('');
      onClose();
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Report this ${NOUN[targetType]}`}
      description="Reports go to our moderation team. The other person is never told who reported them."
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="danger" disabled={!reason} loading={mutation.isPending} onClick={() => mutation.mutate()}>
            Send report
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <SelectField
          label="What is wrong?"
          placeholder="Choose a reason"
          value={reason}
          onChange={(e) => setReason(e.target.value as ReportReason)}
          options={optionsFrom(REPORT_REASONS, REPORT_REASON_LABELS)}
        />
        <TextAreaField
          label="Details"
          optional
          maxLength={1000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          hint="Anything that helps us understand what happened. If you are in immediate danger, contact local emergency services."
        />
        <FormError message={mutation.isError ? errorMessage(mutation.error) : null} />
      </div>
    </Modal>
  );
}
