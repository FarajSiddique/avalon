import type { Vote } from "@/shared/views";
import { IconApprove, IconReject } from "@/components/ui/icons";

export function VoteChoices({
  disabled,
  onVote,
}: {
  disabled: boolean;
  onVote: (vote: Vote) => void;
}) {
  return (
    <div className="flex gap-3" data-vote-choices="">
      <button
        type="button"
        className="sl-choice sl-choice--approve"
        disabled={disabled}
        onClick={() => onVote("approve")}
      >
        <IconApprove size={28} />
        Approve
      </button>
      <button
        type="button"
        className="sl-choice sl-choice--reject"
        disabled={disabled}
        onClick={() => onVote("reject")}
      >
        <IconReject size={28} />
        Reject
      </button>
    </div>
  );
}
