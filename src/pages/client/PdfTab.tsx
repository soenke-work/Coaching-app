import { StartPlanCard } from './StartPlan';
import type { TabProps } from './shared';

/** Tab „Fahrplan“: Start-Fahrplan für den Klienten als PDF */
export default function PdfTab(props: TabProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <StartPlanCard {...props} />
    </div>
  );
}
