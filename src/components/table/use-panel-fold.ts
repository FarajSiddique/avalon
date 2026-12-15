import { useState } from "react";

let waitingFolded = true;

interface FoldChoice {
  step: string;
  acting: boolean;
  folded: boolean;
}

export interface PanelFold {
  folded: boolean;
  toggle: () => void;
}

function nextChoice(
  held: FoldChoice,
  step: string,
  acting: boolean,
): FoldChoice {
  const actedThisStep = held.step === step && held.acting && !acting;

  return {
    step,
    acting,
    folded: actedThisStep ? held.folded : acting ? false : waitingFolded,
  };
}

export function usePanelFold(step: string, acting: boolean): PanelFold {
  const [held, setHeld] = useState<FoldChoice>(() => ({
    step,
    acting,
    folded: acting ? false : waitingFolded,
  }));
  let choice = held;

  if (held.step !== step || held.acting !== acting) {
    choice = nextChoice(held, step, acting);
    setHeld(choice);
  }

  const toggle = () => {
    const folded = !choice.folded;

    if (!acting) {
      waitingFolded = folded;
    }

    setHeld({ ...choice, folded });
  };

  return { folded: choice.folded, toggle };
}
