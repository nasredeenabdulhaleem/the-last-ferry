export interface StoryStatus { ready: boolean; strict: boolean; requireAll: boolean; missing: string[]; broken: string[]; message: string }
export interface ProofSummary {
  stale: boolean; failures: string[]; endings: Record<string, boolean>; endingHow: Record<string, string>; rough: boolean;
  checked: number; ok: number; blocked: string[]; undecided: string[]; neverOffered: string[]; searched: number; plays: number;
}
export interface ReadSummary { games: number; complete: number; epilogues: number; endings: Record<string, number>; errors: string[]; codes: string[]; unreached: string[] }
export interface Variant { blocker?: boolean; deadEnd?: boolean; badValue?: boolean; visitCount?: boolean }
export function realStory(): StoryStatus;
export function realProofs(options?: { budget?: number }): ProofSummary;
export function miniRead(variant?: Variant, games?: number): ReadSummary;
export function miniProofs(variant?: Variant, options?: { budget?: number; nights?: number[] }): ProofSummary;
