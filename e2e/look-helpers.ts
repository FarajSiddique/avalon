import { expect, type Locator } from "@playwright/test";
import {
  LOOK_PARTS,
  PART_LABELS,
  type LookPart,
} from "../src/components/lobby/look-parts";

function partOf(look: string): LookPart {
  const part = LOOK_PARTS.find((p) => look.startsWith(`${p}:`));

  if (!part) {
    throw new Error(`"${look}" is not a part:item look option`);
  }

  return part;
}

export async function showLookPart(
  dialog: Locator,
  part: LookPart,
): Promise<void> {
  await expect(dialog).toBeVisible();
  const tab = dialog.getByRole("tab", { name: PART_LABELS[part], exact: true });

  if ((await tab.count()) > 0) {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
  }
}

export async function lookOption(
  dialog: Locator,
  look: string,
): Promise<Locator> {
  await showLookPart(dialog, partOf(look));

  return dialog.locator(`[data-look="${look}"]`);
}

export async function pickLook(
  dialog: Locator,
  look: string,
): Promise<Locator> {
  const option = await lookOption(dialog, look);

  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "true");

  return option;
}
