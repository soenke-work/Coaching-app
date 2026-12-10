import type { ReactNode } from 'react';
import { useConfig } from '../ui/hooks';
import { Card } from '../ui/kit';

const F = ({ children }: { children: ReactNode }) => <code className="my-1 block overflow-x-auto rounded-lg bg-slate-100 px-3 py-2 text-[13px] text-slate-800">{children}</code>;
const Src = ({ children }: { children: ReactNode }) => <p className="mt-2 text-xs text-slate-500">Quelle: {children}</p>;

export default function Methodik() {
  const c = useConfig();
  const pct = (v: number) => (v * 100).toLocaleString('de-DE');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Methodik &amp; Quellen</h1>
      <p className="text-sm text-slate-600">Alle Formeln sind als getestete Funktionen umgesetzt (57 Unit-Tests). Werte in den Einstellungen änderbar; hier stehen immer die aktuell verwendeten.</p>

      <Card title="1. Körperzusammensetzung">
        <p className="text-sm">Navy-Methode (metrisch), Männer: Bauch auf Nabelhöhe. Frauen: Taille an der schmalsten Stelle, Hüfte an der breitesten.</p>
        <F>Männer: KFA = 495 / (1,0324 − 0,19077·log10(Bauch − Hals) + 0,15456·log10(Größe)) − 450</F>
        <F>Frauen: KFA = 495 / (1,29579 − 0,35004·log10(Taille + Hüfte − Hals) + 0,22100·log10(Größe)) − 450</F>
        <F>FFM = Gewicht × (1 − KFA)</F>
        <p className="text-sm">Genauigkeit: DEXA ±2, Caliper/Navy ±3–4, BIA/visuell ±5 %-Punkte.</p>
        <p className="mt-2 text-sm">Referenzgewicht bei hohem KFA (Männer &gt; {c.highBf.m} %, Frauen &gt; {c.highBf.f} %): FFM ÷ (1 − {c.referenceBf.m}/{c.referenceBf.f} %). Ohne KFA ab BMI &gt; {c.referenceBmi.threshold}: Gewicht bei BMI {c.referenceBmi.target}.</p>
        <Src>Hodgdon &amp; Beckett 1984 (Naval Health Research Center); metrische Form gegen Original-Zoll-Formel getestet.</Src>
      </Card>

      <Card title="2. Grundumsatz (BMR)">
        <F>Mifflin-St Jeor: 10·kg + 6,25·cm − 5·Alter + 5 (Männer) bzw. − 161 (Frauen)</F>
        <F>Cunningham 1980: 500 + 22·FFM</F>
        <F>Katch-McArdle: 370 + 21,6·FFM</F>
        <F>Ten Haaf 2014 (Gewicht): 11,936·kg + 587,728·m − 8,129·Alter + 191,027·(Mann=1) + 29,279</F>
        <F>Ten Haaf 2014 (FFM): 22,771·FFM + 484,264</F>
        <p className="text-sm">Hauptwert: KFA per DEXA, Caliper oder Navy → Cunningham. KFA per BIA → Mittelwert aus Cunningham und Mifflin. Kein KFA oder visuell geschätzt → Mifflin.</p>
        <Src>Mifflin et al. 1990, Am J Clin Nutr; Cunningham 1980, Am J Clin Nutr; ten Haaf &amp; Weijs 2014, PLoS One (bei Sportlern validiert).</Src>
      </Card>

      <Card title="3. Gesamtumsatz (TDEE)">
        <F>TDEE = (BMR + Alltag + Schritte + Training + Cardio) ÷ (1 − TEF)</F>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Alltag ohne Schritte: pauschal {pct(c.dailyLifeNeatFactor)} % des BMR.</li>
          <li>Schritte: Schritte × {c.stepLengthFactor} × Größe = km; km × kg × {c.walkingNetKcalPerKgKm} kcal (netto).</li>
          <li>Training/Cardio: (MET − 1) × kg × Stunden. MET Kraft leicht/mittel/hart = {c.strengthMet.leicht}/{c.strengthMet.mittel}/{c.strengthMet.hart}. „− 1“, weil der Ruheumsatz schon im BMR steckt.</li>
          <li>TEF: {pct(c.tef)} % des Gesamtumsatzes.</li>
          <li>Fallback: BMR × PAL.</li>
          <li>Genau getrackte Aufnahme bei stabilem Gewicht hat Vorrang. Geschätzte Aufnahme zählt zu 50 %.</li>
          <li>Manueller TDEE (im Ergebnis-Tab unter „Anpassen“) ersetzt die Formel als Startwert. Die Check-ins passen ihn danach genauso an.</li>
        </ul>
        <Src>Compendium of Physical Activities (Herrmann et al. 2024).</Src>
      </Card>

      <Card title="4. Adaptiver TDEE aus Check-ins">
        <F>TDEE_real = Ø Aufnahme − (Gewichtstrend kg/Tag × {c.kcalPerKg.toLocaleString('de-DE')})</F>
        <p className="text-sm">Trend per linearer Regression über die Wochenschnitte (7-Tage-Mittel) der letzten {c.adaptive.windowWeeks} Wochen. Ab {c.adaptive.minDays} Tagen Daten anteilig, ab {c.adaptive.fullWeightDays} Tagen vollständig. Die ersten {c.adaptive.waterPhaseDays} Tage einer neuen Phase werden ausgeklammert (Wasser, Glykogen).</p>
        <p className="mt-2 text-sm">So passt sich der TDEE automatisch an: Nimmt jemand bei den getrackten Kalorien langsamer ab als geplant, sinkt der berechnete TDEE, und alle Phasenwerte im Ergebnis-Tab sinken mit. Für eine laufende Phase kommt zusätzlich ein Anpassungsvorschlag (siehe 9), den du mit einem Tipp übernimmst.</p>
        <Src>{c.kcalPerKg} kcal/kg: klassischer Richtwert (Wishnofsky 1958). Langfristig überschätzt er den Verlust (Hall 2008), deshalb wird über die Check-ins nachgesteuert.</Src>
      </Card>

      <Card title="5. Phasen">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th>Phase</th><th>Ziel</th><th>Fett</th></tr></thead>
          <tbody>
            {c.phases.map(p => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="py-1">{p.label}</td>
                <td>{p.id.endsWith('_cut') ? `${p.ratePctPerWeek.toLocaleString('de-DE')} % KG/Woche` : p.surplusPct ? `${pct(p.surplusPct.anfaenger)} / ${pct(p.surplusPct.fortgeschritten)} / ${pct(p.surplusPct.erfahren)} % vom TDEE (Anf./Fortg./Erf.)` : '±0'}</td>
                <td>{pct(p.fatPctOfKcal)} %</td>
              </tr>
            ))}
          </tbody>
        </table>
        <F>Cut: Defizit/Tag = Rate × KG × {c.kcalPerKg} ÷ 7</F>
        <p className="text-sm">Harter Cut mit {(-c.hardCutHighRate.ratePctPerWeek).toLocaleString('de-DE')} % erst ab KFA ≥ {c.hardCutHighRate.minBf.m} % (Männer) bzw. {c.hardCutHighRate.minBf.f} % (Frauen). Aufbau über Überschuss in %, weil Gewichtszunahme teils Muskel ist und keinen festen kcal/kg-Wert hat.</p>
        <Src>Helms, Aragon &amp; Fitschen 2014, JISSN (Cut 0,5–1 % KG/Woche, Fett 15–30 %); Iraki et al. 2019, Sports (Aufbau 10–20 % Überschuss, 0,25–0,5 % KG/Woche, Erfahrene konservativer).</Src>
      </Card>

      <Card title="6. Makros">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li><b>Protein im Cut:</b> 2,3–3,1 g/kg FFM, je härter der Cut und je niedriger der KFA, desto höher. Ohne KFA 2,0–2,4 g/kg (Referenz-)Gewicht.</li>
          <li><b>Protein Erhalt/Aufbau:</b> 1,6–2,2 g/kg (Referenz-)Gewicht.</li>
          <li><b>Fett:</b> Anteil je Phase, nie unter {c.fat.minPerKg.m} g/kg (Männer) bzw. {c.fat.minPerKg.f} g/kg (Frauen). Das ist ein Praxis-Richtwert; Iraki 2019 nennt 0,5–1,5 g/kg.</li>
          <li><b>Kohlenhydrate:</b> Rest.</li>
          <li><b>Ballaststoffe:</b> {c.fiber.perThousandKcal} g/1000 kcal, mindestens {c.fiber.minPerDay} g (DGE).</li>
          <li><b>Wasser:</b> {c.water.mlPerKg} ml/kg + {c.water.mlPerTrainingHour} ml pro Trainingsstunde (Richtwert).</li>
          <li><b>Trainingstag/Ruhetag:</b> Protein und Fett gleich, der Trainingsverbrauch kommt an Trainingstagen als Kohlenhydrate dazu. Die Wochenkalorien bleiben gleich.</li>
          <li><b>Pro Mahlzeit:</b> {c.protein.perMealPerKg.min}–{c.protein.perMealPerKg.max} g Protein/kg.</li>
        </ul>
        <Src>Helms et al. 2014 (JISSN, Protein im Defizit); Phillips &amp; van Loon 2011; Morton et al. 2018 (BJSM, Meta-Analyse); Schoenfeld &amp; Aragon 2018 (JISSN).</Src>
      </Card>

      <Card title="7. Erfahrungsstufe & natürliches Limit">
        <F>FFMI (normalisiert) = FFM ÷ Größe² + 6,1 × (1,8 − Größe in m)</F>
        <F>Potenzial = (FFMI − untrainiert) ÷ (Limit − untrainiert)</F>
        <p className="text-sm">Limit Männer {c.ffmi.limit.m}, Frauen {c.ffmi.limit.f}; untrainiert {c.ffmi.untrained.m} bzw. {c.ffmi.untrained.f}. Unter {pct(c.ffmi.levelThresholds.fortgeschritten)} % Anfänger, ab {pct(c.ffmi.levelThresholds.erfahren)} % Erfahren. Ab {c.experienceYears.fortgeschritten} Trainingsjahr mindestens Fortgeschritten. Ohne KFA nach Jahren (&lt; {c.experienceYears.fortgeschritten} / &lt; {c.experienceYears.erfahren} / ab {c.experienceYears.erfahren}).</p>
        <Src>Kouri et al. 1995 (Clin J Sport Med); Kyle et al. 2003 (Nutrition, Normalwerte); Harty et al. 2019 (Athletinnen, 97,5. Perzentile 23,9). Das Limit ist ein Richtwert, Ausreißer nach oben gibt es.</Src>
      </Card>

      <Card title="8. Ziel-Planer">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Muskelaufbau pro Monat (% KG): Anfänger {c.muscleGainPctPerMonth.anfaenger.min}–{c.muscleGainPctPerMonth.anfaenger.max}, Fortgeschritten {c.muscleGainPctPerMonth.fortgeschritten.min}–{c.muscleGainPctPerMonth.fortgeschritten.max}, Erfahren {c.muscleGainPctPerMonth.erfahren.min}–{c.muscleGainPctPerMonth.erfahren.max}. Frauen × {c.femaleMuscleFactor}. Die Stufe wird Woche für Woche aus der wachsenden Magermasse neu bestimmt; am Limit gibt es keinen weiteren Aufbau.</li>
          <li>Ampel Muskelziel: grün bis zur unteren Spanne, gelb bis zur oberen, rot darüber.</li>
          <li>Abnehmen: bis 0,75 % KG/Woche grün, bis zum maximalen Wert gelb (harter Cut), darüber rot. Rot auch, wenn ein harter Cut länger als {c.maxHardCutWeeks} Wochen nötig wäre oder der End-KFA zu niedrig ist.</li>
          <li>KFA über {c.cutFirstBf.m} % (Männer) bzw. {c.cutFirstBf.f} % (Frauen): erst Cut auf ca. {c.cutFirstTargetBf.m}/{c.cutFirstTargetBf.f} %. Im Aufbau Mini-Cut ({c.miniCutWeeks} Wochen) ab {c.bulkCeilingBf.m}/{c.bulkCeilingBf.f} %.</li>
          <li>Diet Break: nach {c.dietBreak.afterWeeks} Wochen Defizit {c.dietBreak.lengthWeeks} Woche Erhalt. Im Cut stammen {pct(c.leanLossFraction)} % des Verlusts aus Magermasse.</li>
          <li>Ohne KFA wird er grob aus dem BMI geschätzt (Deurenberg 1991) und so gekennzeichnet.</li>
          <li><b>„So schnell wie möglich“:</b> Die App simuliert Woche für Woche mehrere Strategien und nimmt die schnellste: Lean Bulk oder Bulk, jeweils mit Mini-Cuts; bei hohem KFA vorher Cut oder Rekomposition. Lean Bulk wird bevorzugt; ein Bulk nur, wenn er mehr als 4 Wochen schneller ist (typisch: sehr dünne Anfänger mit viel Potenzial).</li>
          <li>Anteil des möglichen Muskelaufbaus je Phase (Anfänger/Fortgeschritten/Erfahren): Lean Bulk {c.muscleRateFactor.lean_bulk.anfaenger}/{c.muscleRateFactor.lean_bulk.fortgeschritten}/{c.muscleRateFactor.lean_bulk.erfahren}, Bulk {c.muscleRateFactor.bulk.anfaenger}/{c.muscleRateFactor.bulk.fortgeschritten}/{c.muscleRateFactor.bulk.erfahren}, Rekomposition {c.muscleRateFactor.rekomp.anfaenger}/{c.muscleRateFactor.rekomp.fortgeschritten}/{c.muscleRateFactor.rekomp.erfahren}, Cut {c.muscleRateFactor.cut.anfaenger}/{c.muscleRateFactor.cut.fortgeschritten}/{c.muscleRateFactor.cut.erfahren} (Cut nur bei hohem KFA).</li>
          <li>Abnehmen „so schnell wie möglich“: harter Cut höchstens {c.maxHardCutWeeks} Wochen und nur bei ausreichendem KFA, danach normaler Cut, bei niedrigem KFA leichter Cut, mit Diet Breaks. Bei Essstörung in der Vorgeschichte oder Schwangerschaft/Stillzeit nie harter Cut.</li>
        </ul>
        <Src>Aragon-Modell (Praxis-Heuristik, nicht peer-reviewed); Roberts et al. 2020 und Refalo et al. 2025 (relative Hypertrophie Frauen ≈ Männer, absolut weniger); Forbes (P-Ratio); Iraki et al. 2019 (Überschuss nach Trainingsstand); Helms et al. 2023, Sports Med Open (5 % vs. 15 % Überschuss: kaum Unterschied bei Muskeln, mehr Fett); Barakat et al. 2020, Strength Cond J (Rekomposition auch bei Trainierten möglich).</Src>
      </Card>

      <Card title="9. Anpassungen & Sicherheit">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Weicht die Wochenrate {c.adjust.minWeeksOffTrack} Wochen in Folge um mehr als {c.adjust.toleranceRatePct.toLocaleString('de-DE')} %-Punkte vom Soll ab, wird eine Anpassung vorgeschlagen: Differenz × {c.kcalPerKg} ÷ 7, maximal ±{c.adjust.maxStepKcal} kcal pro Schritt. Kürzungen kommen zu ⅔ aus Kohlenhydraten und zu ⅓ aus Fett (nie unter die Untergrenze), Erhöhungen nur aus Kohlenhydraten. Du bestätigst jede Anpassung selbst.</li>
          <li>Warnungen bei: Kalorien unter BMR, hartem Cut über {c.maxHardCutWeeks} Wochen oder bei KFA unter {c.hardCutMinBf.m}/{c.hardCutMinBf.f} %, KFA unter {c.lowBf.m}/{c.lowBf.f} %, Fett unter der Untergrenze, {c.dietBreak.afterWeeks}+ Wochen Defizit, Vorerkrankungen, Medikamenten, Schwangerschaft, Essstörung, Alter unter 18.</li>
        </ul>
      </Card>
    </div>
  );
}
