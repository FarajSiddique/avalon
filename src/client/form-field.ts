import { NAME_MAX_LENGTH, NAME_PATTERN } from "@/shared/constants";

export const NAME_MISSING = "Enter your name first.";
export const NAME_TOO_LONG = `Use ${NAME_MAX_LENGTH} characters or fewer.`;
export const NAME_INVALID = "That name is not valid.";

export function nameProblem(name: string): string | null {
  if (!name) {
    return NAME_MISSING;
  }

  if (name.length > NAME_MAX_LENGTH) {
    return NAME_TOO_LONG;
  }

  return NAME_PATTERN.test(name) ? null : NAME_INVALID;
}

export function focusField(form: HTMLFormElement, name: string): void {
  form.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus();
}
