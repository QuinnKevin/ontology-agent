export const LEVEL_TEXT: Record<string, string>;
export const STATUS_TEXT: Record<string, string>;
export function buildWorkbenchModel(snap: any): any;
export function classifyCandidates(candidates: any[], currentRole: string): { pending: any[]; mine: any[]; expired: any[]; disposed: any[] };