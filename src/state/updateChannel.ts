// The person's answer to the build's opt-in update channel
// (lib/updateChannel.ts), kept in the app settings on this Mac
// (state/appExtras.ts). Never in a vault's settings: a copied vault must not
// carry a yes to another Mac.

import { create } from "zustand";

import type { UpdateChannelConsent } from "../lib/updateChannel";

export const useUpdateChannel = create<{ consent: UpdateChannelConsent | null }>(() => ({
  consent: null,
}));
