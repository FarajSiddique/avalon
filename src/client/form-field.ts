import { NAME_PATTERN } from "@/shared/constants";

export const NAME_MISSING = "Enter your name first.";
export const NAME_INVALID = "That name is not valid.";

export function nameProblem(name: string): string | null {
  if (!name) {
    return NAME_MISSING;
  }

  return NAME_PATTERN.test(name) ? null : NAME_INVALID;
}

export function focusField(form: HTMLFormElement, name: string): void {
  form.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus();
}
