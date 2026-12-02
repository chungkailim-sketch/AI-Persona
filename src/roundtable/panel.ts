/**
 * The panel: the personas the team ticked and approved on the Personas step. The roundtable and the
 * swarm debate run on this same group — a persona that is approved but unticked (switched off) sits
 * both out, and one that was never approved cannot take part at all.
 */

export interface PanelVersionLike {
  approval?: string | null;
  enabled?: boolean | null;
}

/** Approved and switched on: a member of the panel. */
export function onPanel(v: PanelVersionLike | null | undefined): boolean {
  return v?.approval === 'APPROVED' && v.enabled !== false;
}

/** The smallest panel a roundtable or a debate can run on. */
export const MIN_PANEL = 2;

/** The debate takes half the panel, rounded up — the half most relevant to the hypothesis — never fewer than two. */
export function debatePanelSize(panel: number): number {
  return Math.min(panel, Math.max(MIN_PANEL, Math.ceil(panel / 2)));
}
