import type { ActionState } from "@/lib/action-state";

// A refusal the household fixes on Configurações > IA carries the way there.
export type AiActionState = ActionState & { settingsLink?: boolean };
