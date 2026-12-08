import { NotYetBuilt } from '@/ui/BuildStatus';

export const metadata = { title: 'Simulations · Persona Intelligence' };

export default function Page() {
  return (
    <NotYetBuilt
      title="Simulations"
      phase="P4"
      summary="Simulation runs: configuration, stage-by-stage progress, and the deterministic record of what was executed."
      delivers={[
        "Nine-stage orchestration with a recorded plan hash and seed",
        "Durable job queue that survives a worker restart",
        "Cancellation, retry and a complete per-stage audit trail",
      ]}
    />
  );
}
