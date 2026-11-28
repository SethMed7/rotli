// The name a theme family shows. The family ids, and what Settings saves,
// are Rotli's; a host may show its own name for any of them
// (`AppHost.themeFamilyNames`). docs/architecture/host-seams.md, "The look"

import { THEME_FAMILY_PRESENTATIONS, type ThemeFamily } from "../state/themeChoices";
import { type AppHost, appHost, DEFAULT_PRODUCT_NAME } from "./registry";

/** Rotli's house family (`warm`) carries Rotli's own name standalone. Under a
 * host it is "Warm", its environments' own word, unless the host names it. */
export function themeFamilyName(family: ThemeFamily, host: AppHost | null = appHost()): string {
  const named = host?.themeFamilyNames?.[family];
  if (named) return named;
  if (family === "warm" && !host) return DEFAULT_PRODUCT_NAME;
  return THEME_FAMILY_PRESENTATIONS.find((p) => p.family === family)?.label ?? family;
}
