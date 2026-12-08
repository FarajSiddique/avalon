import { MESSAGE_BURST, MESSAGE_REFILL_PER_S } from "@/shared/constants";

export interface Budget {
  tokens: number;
  refilledAt: number;
  limited: boolean;
}

export interface Spent {
  budget: Budget;
  allowed: boolean;
  firstRefusal: boolean;
}

export function fullBudget(now: number): Budget {
  return { tokens: MESSAGE_BURST, refilledAt: now, limited: false };
}

export function spend(budget: Budget, now: number): Spent {
  const elapsed = Math.max(0, now - budget.refilledAt);
  const tokens = Math.min(
    MESSAGE_BURST,
    budget.tokens + (elapsed / 1000) * MESSAGE_REFILL_PER_S,
  );
  const limited = budget.limited && tokens < MESSAGE_BURST;

  if (tokens >= 1) {
    return {
      budget: { tokens: tokens - 1, refilledAt: now, limited },
      allowed: true,
      firstRefusal: false,
    };
  }

  return {
    budget: { tokens, refilledAt: now, limited: true },
    allowed: false,
    firstRefusal: !limited,
  };
}

export function readBudget(stored: unknown, now: number): Budget {
  if (
    typeof stored === "object" &&
    stored !== null &&
    "tokens" in stored &&
    typeof stored.tokens === "number" &&
    "refilledAt" in stored &&
    typeof stored.refilledAt === "number" &&
    "limited" in stored &&
    typeof stored.limited === "boolean"
  ) {
    return {
      tokens: stored.tokens,
      refilledAt: stored.refilledAt,
      limited: stored.limited,
    };
  }

  return fullBudget(now);
}
