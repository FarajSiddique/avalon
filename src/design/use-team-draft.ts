import { useState } from "react";
import type { PlayerId } from "@/shared/views";

export interface TeamDraft {
  draftIds: Array<PlayerId>;
  toggle: (id: PlayerId) => void;
  isPicked: (id: PlayerId) => boolean;
  complete: boolean;
  remaining: number;
}

export function useTeamDraft(
  teamSize: number,
  initial: ReadonlyArray<PlayerId> = [],
): TeamDraft {
  const [draftIds, setDraftIds] = useState<Array<PlayerId>>([...initial]);

  return {
    draftIds,
    isPicked: (id) => draftIds.includes(id),
    complete: draftIds.length === teamSize,
    remaining: teamSize - draftIds.length,
    toggle: (id) =>
      setDraftIds((current) => {
        if (current.includes(id)) {
          return current.filter((x) => x !== id);
        }

        if (current.length >= teamSize) {
          return current;
        }

        return [...current, id];
      }),
  };
}
