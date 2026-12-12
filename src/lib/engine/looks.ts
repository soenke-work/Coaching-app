/** Ohne Abhängigkeiten, damit das Klienten-Formular es nutzen kann, ohne die Rechenlogik mitzuladen */
/** Zielfigur in Alltagssprache (mehrere möglich) */
export type Look = 'schlanker' | 'flach' | 'bauchmuskeln' | 'straffer' | 'muskuloeser' | 'breiter' | 'po_beine';
export const LOOKS: { id: Look; label: string }[] = [
  { id: 'schlanker', label: 'Etwas schlanker' },
  { id: 'flach', label: 'Flacher Bauch' },
  { id: 'bauchmuskeln', label: 'Bauchmuskeln sichtbar' },
  { id: 'straffer', label: 'Straffer / definierter' },
  { id: 'muskuloeser', label: 'Muskulöser / sportlicher' },
  { id: 'breiter', label: 'Breiter (Schultern, Brust, Rücken)' },
  { id: 'po_beine', label: 'Mehr Po / Beine' },
];
