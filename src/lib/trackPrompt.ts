/** Texte für das Tracking mit ChatGPT/Claude (Wochen-Bogen, Formular, Fahrplan). Ohne Abhängigkeiten. */

/** Einmal zu Beginn des Coachings in einen eigenen Chat einfügen; gilt für das ganze Coaching */
export const START_PROMPT = 'Du bist ab jetzt mein Ernährungs-Tracker für mein Coaching. Ich schreibe dir jeden Tag das Datum, mein Morgengewicht und was ich gegessen und getrunken habe. Schätze dazu Kalorien, Protein, Fett und Kohlenhydrate. Schreib nach jeder Nachricht ganz am Ende eine Zeile genau so: Tagessumme [Datum]: … kcal · … g Protein · … g Fett · … g Kohlenhydrate. Trage ich am selben Tag etwas nach, rechne es zur Tagessumme dazu. Wenn ich „Wochenübersicht“ schreibe, gib mir eine Tabelle mit einer Zeile pro Tag: Datum, Gewicht, Kalorien, Protein, Fett, Kohlenhydrate.';

/** Satz vor dem Check-in, mit den Tagen der Woche (TT.MM.) */
export const weekPrompt = (from: string, to: string) => `Wochenübersicht vom ${from} bis ${to}`;
