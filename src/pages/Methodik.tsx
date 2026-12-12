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
          <li>Manueller TDEE (Tab Übersicht, unter „Anpassen“) ersetzt die Formel als Startwert. Die Check-ins passen ihn danach genauso an.</li>
        </ul>
        <Src>Compendium of Physical Activities (Herrmann et al. 2024).</Src>
      </Card>

      <Card title="4. Adaptiver TDEE aus Check-ins">
        <F>TDEE_real = Ø Aufnahme − (Gewichtstrend kg/Tag × {c.kcalPerKg.toLocaleString('de-DE')})</F>
        <p className="text-sm">Trend per linearer Regression über die Wochenschnitte (7-Tage-Mittel) der letzten {c.adaptive.windowWeeks} Wochen. Ab {c.adaptive.minDays} Tagen Daten anteilig, ab {c.adaptive.fullWeightDays} Tagen vollständig. Die ersten {c.adaptive.waterPhaseDays} Tage einer neuen Phase werden ausgeklammert (Wasser, Glykogen). Hat sich die Schrittzahl geändert, wird der Unterschied der letzten Woche zum Schnitt dazugerechnet, damit der Wert nicht hinterherhinkt <b>[Modell]</b>.</p>
        <p className="mt-2 text-sm">So passt sich der TDEE automatisch an: Nimmt jemand bei den getrackten Kalorien langsamer ab als geplant, sinkt der berechnete TDEE, und alle Phasenwerte im Tab Übersicht sinken mit. Für eine laufende Phase kommt zusätzlich ein Anpassungsvorschlag (siehe 9), den du mit einem Tipp übernimmst.</p>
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
          <li><b>Protein im Cut</b> <b>[Studie]</b>: untere Hälfte von 2,3–3,1 g/kg FFM (leicht 2,3, normal 2,4, hart 2,6; bei wenig Körperfett bis +0,3). Ohne KFA 1,8–2,2 g/kg (Referenz-)Gewicht. Mehr bringt laut Meta-Analyse kaum zusätzlich Muskeln, kostet aber Kalorien für Kohlenhydrate.</li>
          <li><b>Protein Erhalt/Aufbau:</b> 1,6–2,2 g/kg (Referenz-)Gewicht.</li>
          <li><b>Fett:</b> Anteil je Phase, nie unter {c.fat.minPerKg.m} g/kg (Männer) bzw. {c.fat.minPerKg.f} g/kg (Frauen). Das ist ein Praxis-Richtwert; Iraki 2019 nennt 0,5–1,5 g/kg.</li>
          <li><b>Kohlenhydrate:</b> Rest.</li>
          <li><b>Ballaststoffe:</b> {c.fiber.perThousandKcal} g/1000 kcal, mindestens {c.fiber.minPerDay} g (DGE).</li>
          <li><b>Trinken</b> <b>[Praxis]</b>: {c.water.mlPerKg} ml/kg + {c.water.mlPerTrainingHour} ml pro Trainingsstunde. Wasser aus dem Essen (ca. 20 %) kommt dazu; zusammen entspricht das der EFSA-Empfehlung.</li>
          <li><b>Trainingstag/Ruhetag:</b> Protein und Fett gleich, der Trainingsverbrauch kommt an Trainingstagen als Kohlenhydrate dazu. Die Wochenkalorien bleiben gleich.</li>
          <li><b>Pro Mahlzeit:</b> ca. {c.protein.perMealPerKg.min}–{c.protein.perMealPerKg.max} g Protein/kg als Orientierung. Ein Maximum gibt es nicht; die Tagesmenge zählt am meisten.</li>
        </ul>
        <Src>Helms et al. 2014 (JISSN, Protein im Defizit); Phillips &amp; van Loon 2011; Morton et al. 2018 (BJSM, Meta-Analyse); Schoenfeld &amp; Aragon 2018 (JISSN); Trommelen et al. 2023 (Cell Rep Med, 100 g Protein auf einmal); EFSA 2010 (Wasser).</Src>
      </Card>

      <Card title="7. Erfahrungsstufe & natürliches Limit">
        <F>FFMI (normalisiert) = FFM ÷ Größe² + 6,1 × (1,8 − Größe in m)</F>
        <F>Potenzial = (FFMI − untrainiert) ÷ (Limit − untrainiert)</F>
        <p className="text-sm">Limit Männer {c.ffmi.limit.m}, Frauen {c.ffmi.limit.f}; untrainiert {c.ffmi.untrained.m} bzw. {c.ffmi.untrained.f}. Unter {pct(c.ffmi.levelThresholds.fortgeschritten)} % Anfänger, ab {pct(c.ffmi.levelThresholds.erfahren)} % Erfahren. Ab {c.experienceYears.fortgeschritten} Trainingsjahr mindestens Fortgeschritten. Ohne KFA nach Jahren (&lt; {c.experienceYears.fortgeschritten} / &lt; {c.experienceYears.erfahren} / ab {c.experienceYears.erfahren}).</p>
        <Src>Kouri et al. 1995 (Clin J Sport Med); Kyle et al. 2003 (Nutrition, Normalwerte); Harty et al. 2019 (Athletinnen, 97,5. Perzentile 23,9). Das Limit ist ein Richtwert, Ausreißer nach oben gibt es.</Src>
      </Card>

      <Card title="8. Plan (Ziel-Planer)">
        <p className="mb-2 text-sm text-slate-600">Kennzeichnung: <b>[Studie]</b> gut belegt · <b>[Praxis]</b> verbreitete Coaching-Regel, kaum direkt untersucht · <b>[Modell]</b> Annahme der App, plausibel, aber nicht direkt belegt.</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li><b>Eingabe:</b> Häkchen (mehrere möglich): Einfach besser aussehen · Abnehmen · Muskeln aufbauen · Gewicht halten. Dazu optional Zielwerte (Wunschgewicht, Zielfigur in Alltagssprache oder Ziel-KFA, Muskeln) und die verfügbare Zeit. Es gibt keine Zusatzwünsche: Die Priorität und die Reihenfolge der Phasen setzt die App.</li>
          <li><b>Rangfolge:</b> 1. Zeit (so schnell wie sinnvoll), 2. das eigentliche Ziel, 3. der beste Weg dorthin. Immer der direkte Weg, kein „erst stark runter, dann wieder hoch“. Mit Zielwert geht der Plan bis zum Ziel; dauert er länger als ca. {Math.round(c.plan.realisticWeeks / 4.345)} Monate, zeigt die App zusätzlich, was in dieser Zeit realistisch ist. Typische Coachings dauern 3–6 Monate, viele Abbrüche passieren in den ersten Wochen, früher Erfolg hält dran (DIRECT 2009) <b>[Studie]</b>; die typische Coaching-Dauer selbst ist nur <b>[Praxis]</b>. Ohne Zielwert plant sie rollierend die nächsten {c.plan.horizonWeeks} Wochen.</li>
          <li><b>Häkchen → Hauptziel:</b> Abnehmen + Muskeln → moderates Defizit; nur Abnehmen → Cut; Muskeln + Gewicht halten → Rekomposition; nur Muskeln → Lean Bulk; Abnehmen + Gewicht halten → Abnehmen (Widerspruch, Hinweis). „Besser aussehen“ (oder nichts angekreuzt): nach KFA – über {c.plan.aussehen.highBf.m}/{c.plan.aussehen.highBf.f} % erst abnehmen bis {c.plan.aussehen.cutToBf.m}/{c.plan.aussehen.cutToBf.f} %, darüber bis athletisch ({c.plan.athleticBf.m}/{c.plan.athleticBf.f} %) Abnehmen + Muskeln, darunter Lean Bulk. Der nächste Schritt wird vorgeschlagen, sobald er fällig ist <b>[Praxis]</b>.</li>
          <li><b>Zielfigur</b> (mehrere möglich, Männer/Frauen): „flacher Bauch“ ca. {c.plan.look.flach.m}/{c.plan.look.flach.f} % KFA, „Bauchmuskeln sichtbar“ ca. {c.plan.look.bauchmuskeln.m}/{c.plan.look.bauchmuskeln.f} %, „straffer/definierter“ bis athletisch, „etwas schlanker“ ca. {c.plan.look.schlankerPts} %-Punkte weniger. „Muskulöser“, „breiter“, „mehr Po/Beine“: Muskelaufbau ist mit drin (bei zu viel Körperfett erst Abnehmen + Muskeln, sonst Lean Bulk); „breiter“ bzw. „Po/Beine“ geben dir einen Trainings-Hinweis. Bei mehreren KFA-Zielen zählt das niedrigste, eine KFA-Zahl schlägt sie <b>[Praxis]</b>.</li>
          <li><b>Abnehmen:</b> ein Cut im schnellsten muskelschonenden Tempo (siehe Cut-Tempo).</li>
          <li><b>Abnehmen + Muskeln:</b> moderates Defizit, höchstens ca. {c.plan.formen.maxDeficitKcal} kcal/Tag bzw. {c.plan.formen.maxRatePct.toLocaleString('de-DE')} % KG/Woche (Murphy &amp; Koehler 2022; Garthe 2011) <b>[Studie]</b>. Aufbau im Defizit: Anfänger {pct(c.plan.formen.muscleFactor.anfaenger)} %, Fortgeschrittene {pct(c.plan.formen.muscleFactor.fortgeschritten)} %, Erfahrene {pct(c.plan.formen.muscleFactor.erfahren)} % des möglichen Aufbaus <b>[Modell]</b>. Mindestgewicht: wird eingehalten (danach Rekomposition bei gleichem Gewicht), außer es ginge nur über eine lange Rekomposition (mehr als 1,5-mal so lange wie ohne Grenze): dann zählt der KFA, Zeit geht vor.</li>
          <li><b>Muskeln aufbauen:</b> Lean Bulk (+{c.plan.leanBulkSurplus.join('/')} kcal); Bulk (+{c.plan.bulkSurplus.join('/')} kcal) nur bei Untergewicht (BMI unter 18,5). Mehr Überschuss bringt vor allem mehr Fett (Iraki 2019, Helms 2023) <b>[Studie]</b>. Bei KFA über dem Lean-Korridor kein Cut vorneweg: Lean Bulk ab dem aktuellen KFA (Spielraum ca. +{c.plan.highStartRoomPts} %-Punkte) oder erst Rekomposition, der schnellere Weg gewinnt. Dass ein hoher KFA den Muskelaufbau bremst, ist nicht belegt.</li>
          <li><b>Für dich:</b> „Warum dieser Plan?“ zeigt den Entscheidungsweg. Der Realitäts-Check zeigt bei unrealistischen Zielen, was in der Zeit machbar ist, mit Gesprächshilfe. Beim Check-in zeigt Soll/Ist, ob das Zieldatum noch hält. In den ersten 12 Wochen warnt die Übersicht bei Abbruchgefahr (Check-in verpasst, 2 Wochen ohne Fortschritt, deutlich hinter Plan).</li>
          <li><b>Muskel-Obergrenze pro Monat</b> (% KG): Anfänger {c.muscleGainPctPerMonth.anfaenger.min}–{c.muscleGainPctPerMonth.anfaenger.max}, Fortgeschritten {c.muscleGainPctPerMonth.fortgeschritten.min}–{c.muscleGainPctPerMonth.fortgeschritten.max}, Erfahren {c.muscleGainPctPerMonth.erfahren.min}–{c.muscleGainPctPerMonth.erfahren.max}; Frauen × {c.femaleMuscleFactor}; die Stufe wird laufend aus der Magermasse (FFMI) neu bestimmt. <b>[Modell]</b> (Aragon-Modell) – Größenordnung passt zu Iraki 2019 <b>[Studie]</b>.</li>
          <li><b>Überschuss → Muskelanteil:</b> Anteil des möglichen Aufbaus = 1 − (1 − Basis)·e^(−Überschuss/τ) (Anfänger {c.plan.surplusResponse.anfaenger.base}/{c.plan.surplusResponse.anfaenger.tau}, Fortgeschritten {c.plan.surplusResponse.fortgeschritten.base}/{c.plan.surplusResponse.fortgeschritten.tau}, Erfahren {c.plan.surplusResponse.erfahren.base}/{c.plan.surplusResponse.erfahren.tau}). Die Richtung ist belegt: Mehr Überschuss bringt vor allem mehr Fett, bei Fortgeschrittenen kaum mehr Muskeln <b>[Studie]</b>. Die genaue Kurve ist <b>[Modell]</b>.</li>
          <li><b>Energierechnung:</b> Überschuss × 7 pro Woche; aufgebauter Muskel kostet ca. {c.plan.kcalPerKgLean} kcal/kg, der Rest wird Fett (7700 kcal/kg). <b>[Modell]</b> – auch im Lean Bulk entsteht über lange Zeit etwas Fett, Mini-Cuts bauen es wieder ab.</li>
          <li><b>KFA-Korridore</b> (Männer/Frauen): Lean Bulk bis {c.plan.corridor.lean.ceiling.m}/{c.plan.corridor.lean.ceiling.f} %, Mini-Cut zurück auf {c.plan.corridor.lean.floor.m}/{c.plan.corridor.lean.floor.f} %; „immer lean“ {c.plan.corridor.leanStrict.ceiling.m}/{c.plan.corridor.leanStrict.ceiling.f} → {c.plan.corridor.leanStrict.floor.m}/{c.plan.corridor.leanStrict.floor.f} %; Bulk bis {c.plan.corridor.bulk.ceiling.m}/{c.plan.corridor.bulk.ceiling.f} → {c.plan.corridor.bulk.floor.m}/{c.plan.corridor.bulk.floor.f} %. <b>[Praxis]</b> – dass der KFA den Muskelaufbau beeinflusst, ist nicht belegt; die Korridore begrenzen vor allem Fett und Cut-Dauer.</li>
          <li><b>Cut-Tempo:</b> so schnell wie sinnvoll = Minimum aus (a) Alpert-Grenze: max. ca. {c.plan.alpertKcalPerKgFat} kcal Defizit pro kg Fettmasse und Tag <b>[Modell, umstritten]</b> und (b) KFA-abhängiger Obergrenze {c.plan.cutRateCaps.map(r => `${r.rate.toLocaleString('de-DE')} %`).join(' / ')} KG/Woche (ab 0 / {c.plan.cutRateCaps[1].minBf.m}/{c.plan.cutRateCaps[1].minBf.f} / {c.plan.cutRateCaps[2].minBf.m}/{c.plan.cutRateCaps[2].minBf.f} % KFA). 0,5–1 %/Woche für Schlanke ist <b>[Studie]</b> (Helms 2014, Garthe 2011); bei Übergewicht ist schnelles Abnehmen nicht schlechter für die Magermasse (Ashtary-Larky 2020) <b>[Studie]</b>. Keine feste Wochen-Grenze für harte Cuts.</li>
          <li><b>Magermasse im Cut:</b> {pct(c.plan.leanLossBase)} % des Verlusts als Grundwert, plus {pct(c.plan.leanLossPerExcess)} % des Tempos über der Alpert-Grenze, höchstens {pct(c.plan.leanLossMax)} %. <b>[Modell]</b>. Muskelaufbau im Cut nur über {c.plan.cutMuscleMinBf.m}/{c.plan.cutMuscleMinBf.f} % KFA <b>[Praxis]</b>.</li>
          <li><b>Rekomposition:</b> ca. {c.recompRatePct.toLocaleString('de-DE')} % KG/Woche Abnahme mit reduziertem Aufbau – auch bei Trainierten möglich (Barakat 2020) <b>[Studie]</b>, Höhe <b>[Modell]</b>.</li>
          <li><b>Schutzgrenzen</b> (bleiben fest): Essstörung in der Vorgeschichte, Schwangerschaft/Stillzeit oder unter 18 → höchstens {c.plan.guardedCutRatePct.toLocaleString('de-DE')} % KG/Woche, kein harter Cut.</li>
          <li><b>Kalorien je Phase:</b> TDEE skaliert mit (Gewicht ÷ Startgewicht)^{c.plan.tdeeWeightExponent} <b>[Modell]</b>, plus Überschuss bzw. Defizit, auf 10 kcal gerundet; Makros wie bei den Phasen. Richtwerte – die Check-ins passen sie an die echte Entwicklung an.</li>
          <li><b>Ohne KFA</b> plant die App nicht, sondern fragt danach. Nur wenn du es ausdrücklich wählst, schätzt sie ihn grob aus dem BMI (Deurenberg 1991) – bei Trainierten deutlich zu hoch <b>[Studie]</b>. Ein im Profil neu eingetragener KFA zählt sofort, auch gegenüber älteren Check-in-Messungen. Navy-Formel: Männer Größe, Hals, Bauch; Frauen zusätzlich Hüfte. Bei schlanken, trainierten Männern unterschätzt sie den KFA oft <b>[Studie]</b>.</li>
          <li><b>Plan im Alltag:</b> Ein Weg wird mit seiner ersten Phase gestartet; Zeiträume zählen ab dem Planstart. Bei jedem Check-in rechnet die App den Plan vom aktuellen Stand neu. Passt die laufende Phase nicht mehr (z. B. Abnehm-Ziel oder KFA-Grenze erreicht), erscheint „Nächster Schritt laut Plan“ – du wechselst mit einem Tippen. Ein laufender Mini-Cut wird bis zur Untergrenze zu Ende geführt. Manuell gestartete Phasen lösen keine Wechsel-Vorschläge aus.</li>
          <li><b>Endpunkt beim Aufbau</b> („Ende bei“ KFA oder Gewicht): Die App plant am Ende einen Abschluss-Cut im muskelschonenden Tempo ein, bei festem Zeitraum so, dass er genau zum Ende fertig ist. Ohne Endpunkt endet der Plan dort, wo er gerade steht (z. B. bei ca. {c.plan.corridor.lean.ceiling.m} % KFA), und zeigt, was ein Abschluss-Cut kosten würde. Zielgewichte sind feste Werte; ein Muskel-Ziel zählt ab dem Planstart (über die Änderung der fettfreien Masse).</li>
          <li><b>KFA ohne neue Messung</b> wird aus dem Gewichtsverlauf geschätzt: Fettanteil der Gewichtsänderung so, wie der Plan ihn für die Phase rechnet <b>[Modell]</b>. Für Phasenwechsel am besten regelmäßig KFA messen (gleiche Methode).</li>
        </ul>
        <Src>Iraki et al. 2019, Sports (Überschuss 10–20 %, 0,25–0,5 % KG/Woche) · Helms et al. 2023, Sports Med Open (5 % vs. 15 % Überschuss) · Slater et al. 2019, Front Nutr (genauer Bedarf unbekannt) · Helms et al. 2014, JISSN (Cut-Tempo 0,5–1 %) · Garthe et al. 2011, IJSNEM (0,7 vs. 1,4 %/Woche) · Ashtary-Larky et al. 2020, Clin Nutr ESPEN (schnell vs. langsam) · Alpert 2005, J Theor Biol (Theorie) · Barakat et al. 2020, Strength Cond J (Rekomposition) · Aragon-Modell (nicht peer-reviewed) · Roberts 2020, Refalo 2025 (Frauen relativ ≈ Männer).</Src>
      </Card>

      <Card title="9. Anpassungen & Sicherheit">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>Weicht die Wochenrate {c.adjust.minWeeksOffTrack} Wochen in Folge um mehr als {c.adjust.toleranceRatePct.toLocaleString('de-DE')} %-Punkte vom Soll ab, wird eine Anpassung vorgeschlagen: Differenz × {c.kcalPerKg} ÷ 7, maximal ±{c.adjust.maxStepKcal} kcal pro Schritt. Kürzungen kommen zu ⅔ aus Kohlenhydraten und zu ⅓ aus Fett (nie unter die Untergrenze), Erhöhungen nur aus Kohlenhydraten. Du bestätigst jede Anpassung selbst. Wiegt eine Frau mehr als geplant und lag die letzte Woche in der zweiten Zyklushälfte oder in der Periode, wartet die App eine Woche ab (oft 0,5–1 kg Wasser) <b>[Studie]</b>.</li>
          <li><b>Schritt-Ziel</b> <b>[Praxis]</b>: mindestens 10.000 pro Tag; wer schon mehr macht, behält seinen Wert (auf 500 abgerundet). Wer darunter startet, steigert sich um 1.000 pro Woche, bis das Ziel erreicht ist (abschaltbar, Ziel auch von Hand). Die kcal werden mit den Schritten gerechnet, die wirklich gelaufen werden: zu Beginn aus dem Fragebogen, danach aus dem Ø der letzten 2 Check-ins. Ist die Abnahme 2 Wochen zu langsam, zeigt die App neben „kcal runter“ auch „Schritte hoch“ und „beides“: erst Schritte, wenn das Schritt-Ziel noch nicht erreicht wird; beides, wenn es allein über Schritte mehr als +3.000 oder über 15.000 wären; sonst kcal. 1.000 Schritte ≈ 30 kcal bei 80 kg und 1,80 m <b>[Modell]</b>.</li>
          <li><b>Wochenziele</b> je Check-in <b>[Praxis-Richtwerte]</b>: Gewicht innerhalb der Toleranz (doppelt = knapp), kcal ±5 % (±10 % knapp), Protein ab 90 % (80 %), Schritte ab 90 % (75 %), Training wie geplant (eine Einheit weniger = knapp). Liegen die kcal 2 Wochen in Folge mehr als 10 % neben dem Ziel, weist die App darauf hin, erst die Umsetzung zu besprechen statt weiter anzupassen – der adaptive Verbrauch rechnet ohnehin mit den echten kcal.</li>
          <li><b>Check-in-Rhythmus:</b> alle 7 Tage ab dem Anlegen (änderbar). Ein Check-in bis 3 Tage vor oder nach dem Termin zählt für diesen Termin; ein verspäteter Check-in schließt den offenen Termin.</li>
          <li><b>Warnsignale</b> (Hinweise, keine Diagnose; nur aus Check-ins der letzten 3 Wochen):
            <ul className="mt-1 list-[circle] space-y-0.5 pl-5">
              <li>Keine Periode seit 6 Wochen (Hinweis) bzw. 3 Monaten (Achtung). Ausbleibende Periode bei Sportlerinnen ist ein Leitsymptom von zu wenig verfügbarer Energie (RED-S) <b>[Studie]</b>; ab 3 Monaten spricht man von sekundärer Amenorrhoe. Ausnahmen: Hormonspirale, Pille im Langzyklus, Schwangerschaft.</li>
              <li>Energie 3 Wochen bei 1–2 von 5, Schlaf 2 Wochen unter 6 Std. (wenig Schlaf im Defizit erhöht den Anteil Magermasse am Verlust, Nedeltcheva 2010) <b>[Studie]</b>, Hunger 2 Wochen bei 5 im Defizit, Leistung 3 Wochen schlechter <b>[Praxis]</b>.</li>
              <li>Abnahme 2 Wochen in Folge deutlich schneller als geplant (mehr als 0,5 %-Punkte, mindestens 1 % pro Woche; nicht in den ersten 2 Wochen einer Phase wegen Wasser) <b>[Praxis]</b>.</li>
              <li>2 Wochen zu wenig Energie: mit KFA über die Energieverfügbarkeit (Kalorien minus Training, geteilt durch die fettfreie Masse) unter {c.energyAvailability.low} kcal/kg <b>[Studie]</b>, ohne KFA unter {c.minKcal.f.toLocaleString('de-DE')} kcal (Frauen) bzw. {c.minKcal.m.toLocaleString('de-DE')} kcal (Männer) <b>[Praxis]</b>. Unter dem Grundumsatz zu essen ist für sich allein kein Problem.</li>
            </ul>
          </li>
          <li><b>Quartalsbericht</b> alle 12 Wochen <b>[Praxis]</b>: In 4 Wochen liegen Änderungen bei Umfängen oft im Messfehler; nach 12 Wochen sind Veränderungen bei Gewicht, Umfängen und Kraft meist klar sichtbar. Quartale zählen fest ab dem ersten Check-in (Wochen 1–12, 13–24, …). Der Bericht zeigt nur das Quartal: Körper jetzt und Veränderung, Wochenziele als „X von 12 Wochen" (nicht eingetragene Wochen zählen als nicht geschafft und werden extra genannt, Haken ab 80 %), jede Phase mit geplanter und erreichter Gewichtsänderung, Kurven und auf Wunsch Training (Übungen, die neu dazukommen, zählen ab ihrer ersten Einheit; Übungen, die an ihrem Trainingstag seit über 2 Wochen nicht mehr gemacht wurden, gelten als ausgetauscht und zählen im Bericht nicht mit; Pausen wie Krankheit betreffen den ganzen Tag und zählen deshalb nicht; im Plan bleibt alles erhalten).</li>
          <li><b>Zwischen- und Abschlussbericht</b> <b>[Praxis]</b>: immer ab Start, gewichtet nach dem Ziel zum Start. Beim Abnehmen zuerst Gewicht, Taille und Fettmasse; beim Muskelaufbau Magermasse, Arm, Brust, Oberschenkel und Kraft; bei Rekomposition Fett runter und Magermasse rauf, das Gewicht wird ausdrücklich eingeordnet. „Ziel erreicht" steht nur bei 100 % oder mehr, sonst keine Prozentzahl. Keine Erhaltungskalorien. Der <b>Zwischenbericht</b> ist ein Motivationsbericht: Er lässt alles weg, was sich nicht in Richtung Ziel bewegt hat (Veränderungen unter 0,3 kg, 0,5 cm oder 0,3 Prozentpunkten zählen als Messrauschen). Er ändert aber keine Zahl. Was drinsteht, ist echt; das vollständige Bild zeigen Quartals- und Abschlussbericht.</li>
          <li><b>Fett- und Magermasse</b> <b>[Modell]</b>: Gewicht × KFA, nur wenn Anfang und Ende mit derselben Methode gemessen wurden, und immer als „ca.". Navy, Caliper und BIA liegen im Einzelfall oft 3 bis 5 Prozentpunkte daneben <b>[Studie]</b>; der gleichbleibende Fehler einer Methode hebt sich in der Veränderung teilweise auf, ein Methodenwechsel nicht.</li>
          <li><b>Messwoche</b> <b>[Praxis]</b>: Umfänge und KFA nur etwa alle 4 Wochen abfragen. Wöchentliche Änderungen (oft unter 0,5 cm) liegen im Bereich des Messfehlers beim Maßband (ca. 0,5–1 cm) bzw. bei Caliper und BIA (2–5 %-Punkte); über 4 Wochen ist ein echter Trend eher sichtbar. Gewicht dagegen täglich, als Wochenschnitt. Die App schaltet die Messwoche beim Senden automatisch ein, wenn seit 25 Tagen nichts gemessen wurde.</li>
          <li><b>Wochen-Bogen (PDF)</b> <b>[Modell]</b>: Ø Kalorien und Ø Protein kommen aus den Tageswerten. Ist an einem Tag nur „Ziel eingehalten“ angehakt, rechnet die App dort mit dem Zielwert; Tage ohne Angabe fallen raus. Selbstangaben zur Ernährung liegen erfahrungsgemäß eher zu niedrig <b>[Studie]</b>, deshalb zeigt die App beim Einlesen, wie viele Tage geschätzt oder leer waren. Gewicht: Mittel der eingetragenen Morgenwerte.</li>
          <li>Warnungen bei: niedriger Energieverfügbarkeit (mit KFA) bzw. Kalorien unter der Untergrenze (ohne KFA), KFA unter {c.lowBf.m}/{c.lowBf.f} %, Fett unter der Untergrenze, Vorerkrankungen, Medikamenten, Schwangerschaft, Essstörung, Alter unter 18. Hinweis (keine Warnung), wenn ein manueller harter Cut deutlich über der Alpert-Grenze liegt.</li>
        </ul>
      </Card>
      <Card title="10. Training & Progression">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li><b>Quelle:</b> Hevy-Export (CSV, eine Zeile pro Satz), der Wochen-Bogen oder Eintrag von Hand. Beim Einlesen zählen nur Trainings, die noch nicht gespeichert sind (Startzeit + Name). Aufwärm- und Dropsätze zählen nicht für den Fortschritt.</li>
          <li><b>Getrennt nach Trainingstag:</b> Dieselbe Übung wird pro Tag (Name des Workouts, z. B. „Push“) und pro Satz verglichen, weil Reihenfolge und Vorermüdung die Leistung verändern <b>[Studie]</b> (Simão 2012: Übungsreihenfolge). „(copy)“ im Namen wird ignoriert. Trainingstage ohne Training in den letzten 35 Tagen gelten als früherer Plan. Eine Übung bleibt im Plan, solange sie an ihrem Trainingstag in den 2 Wochen vor dessen letzter Einheit gemacht wurde (danach gilt sie als abgesetzt und kommt wieder rein, sobald sie wieder gemacht wird), und eine Pause des ganzen Tages (z. B. Krankheit) ändert nichts.</li>
          <li><b>Doppelte Progression je Satz</b> <b>[Praxis]</b>: gleiches Gewicht und eine Wiederholung mehr, bis der Satz das obere Ende des Bereichs erreicht; dann das nächste Gewicht ab dem unteren Ende. Die nächste Stufe kommt aus dem eigenen Verlauf (Maschinen-Stufen), sonst +2,5 kg (unter 10 kg: +1 kg). Ohne Gewicht: eine Wiederholung mehr. Standard 6–10 Wiederholungen, je Klient und Übung änderbar.</li>
          <li><b>Wiederholungsbereich:</b> Für den Muskelaufbau sind etwa 6–30 Wiederholungen ähnlich wirksam, wenn die Sätze nah am Muskelversagen sind <b>[Studie]</b> (Schoenfeld 2017, 2021). Niedrigere Bereiche sind etwas kraftbetonter, höhere schonen Gelenke bei schweren Übungen <b>[Praxis]</b>.</li>
          <li><b>Steigt / stagniert:</b> Vergleich über das geschätzte 1RM des besten Arbeitssatzes (Epley: kg × (1 + Wdh./30)) <b>[Modell]</b>, nur als Vergleichswert zwischen Einheiten. Stagniert = die letzten 3 Einheiten nicht besser als die 3 davor; fällt = letzte Einheit über 5 % darunter. Ein Hinweis fürs Gespräch, keine automatische Änderung: Schlaf, Kaloriendefizit, Technik oder Erholung können dahinterstecken.</li>
        </ul>
        <Src>Schoenfeld et al. 2017, J Strength Cond Res (Lasten-Metaanalyse) · Schoenfeld et al. 2021, Sports (Wiederholungsbereiche) · Simão et al. 2012, Sports Med (Übungsreihenfolge) · Epley 1985 (1RM-Schätzung). Warnsignale: Mountjoy et al. 2023, Br J Sports Med (IOC-Konsens RED-S) · Loucks et al. 2011, J Sports Sci (Energieverfügbarkeit) · Nedeltcheva et al. 2010, Ann Intern Med (Schlaf im Defizit).</Src>
      </Card>

    </div>
  );
}
