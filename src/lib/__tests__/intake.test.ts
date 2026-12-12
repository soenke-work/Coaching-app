import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { generateIntakePdf, intakeFromFields, parseDate, parseIntakePdf } from '../intake';

async function filled(values: Record<string, string | boolean>) {
  const pdf = await PDFDocument.load(await generateIntakePdf({ coachName: 'Test' }));
  const form = pdf.getForm();
  for (const [k, v] of Object.entries(values)) {
    if (v === true) form.getCheckBox(k).check();
    else if (k.match(/^(geschlecht|kfa_methode|kraft_intensitaet|equipment|gewicht_stabil|tracking|ernaehrungsform|stress|essstoerung|schwanger|zeit|figur)$/)) form.getCheckBox(`${k}__${v}`).check();
    else form.getTextField(k).setText(v as string);
  }
  return pdf.save();
}

describe('Fragebogen-PDF', () => {
  it('ausfüllen und wieder einlesen ergibt einen vollständigen Klienten', async () => {
    const bytes = await filled({
      name: 'Anna Beispiel', geburtsdatum: '03.04.1995', geschlecht: 'f', groesse: '168', gewicht: '68,5',
      kfa: '27', kfa_methode: 'caliper', taille: '78', schritte: '7.500', kraft_einheiten: '3', kraft_minuten: '60',
      kraft_intensitaet: 'mittel', cardio1_art: 'Joggen', cardio1_minuten: '30', cardio1_proWoche: '2',
      trainingsjahre: '1,5', trainingstage: '4', equipment: 'studio', mahlzeiten: '4', tracking: 'geschaetzt',
      ernaehrungsform: 'vegetarisch', unvertraeglichkeiten: 'Laktose', schlaf: '7', stress: '3',
      essstoerung: 'nein', schwanger: 'nein', ziel_muskel: true, ziel_abnehmen: true, zielgewicht: '63,5', figur: 'flach', danach: 'Muskeln aufbauen',
      zeit: 'monate', monate: '6', anlass: 'Hochzeit', sonstiges: 'Knie empfindlich',
      einwilligung: true, einwilligung_datum: '10.12.2026', einwilligung_name: 'Anna Beispiel',
    });
    const r = await parseIntakePdf(bytes);
    expect(r.name).toBe('Anna Beispiel');
    expect(r.consentDate).toBe('2026-12-10');
    expect(r.profile).toMatchObject({
      sex: 'f', birthDate: '1995-04-03', heightCm: 168, weightKg: 68.5, bodyFatPct: 27, bodyFatMethod: 'caliper',
      stepsPerDay: 7500, strengthSessionsPerWeek: 3, trainingYears: 1.5, equipment: 'studio', dietForm: 'vegetarisch',
      allergies: 'Laktose', sleepHours: 7, stress: 3, eatingDisorderHistory: false, pregnantOrBreastfeeding: false,
      cardio: [{ type: 'laufen', minutesPerSession: 30, sessionsPerWeek: 2 }],
    });
    expect(r.goal).toMatchObject({ wants: ['abnehmen', 'muskeln'], main: 'formen', targetWeightKg: 63.5, look: 'flach', mode: 'monate', months: 6, eventName: 'Hochzeit', nextNote: 'Muskeln aufbauen' });
    expect(r.notes).toMatch(/Knie/);
    expect(r.warnings).toEqual([]);
  });

  it('meldet fehlende Einwilligung und unlesbare Werte', () => {
    const r = intakeFromFields({ name: 'X', groesse: 'groß', gewicht: '500', ziel_abnehmen: 'ja', ziel_zunehmen: 'ja' });
    expect(r.warnings.join(' ')).toMatch(/Größe.*nicht lesbar/);
    expect(r.warnings.join(' ')).toMatch(/Gewicht.*unplausibel/);
    expect(r.warnings.join(' ')).toMatch(/Einwilligung/);
    expect(r.goal?.main).toBe('abnehmen'); // Zunehmen weggelassen
  });

  it('Datumsformate', () => {
    expect(parseDate('3.4.95')).toBe('1995-04-03');
    expect(parseDate('1995-04-03')).toBe('1995-04-03');
    expect(parseDate('31.13.2000')).toBeUndefined();
  });
});

describe('Zahlen aus Freitext', () => {
  it('Komma, Punkt, Tausenderpunkt', async () => {
    const { num } = await import('../intake');
    expect(num('68,5')).toBe(68.5);
    expect(num('68.5')).toBe(68.5);
    expect(num('7.500')).toBe(7500);
    expect(num('12.000 Schritte')).toBe(12000);
    expect(num('ca. 2000 kcal')).toBe(2000);
    expect(num('1.234,5')).toBe(1234.5);
  });
});

describe('Andere PDF-Programme (z. B. Apple)', () => {
  /** Werte so speichern, wie es die Apple-Anzeige tut: als Text statt Name, Kreise als Nummer der Option, Zustand aus */
  async function appleStyle(text: Record<string, string>, radios: Record<string, string>, checks: string[], onlyState: string[] = []) {
    const pdf = await PDFDocument.load(await generateIntakePdf({ coachName: 'Test' }));
    const form = pdf.getForm();
    for (const [k, v] of Object.entries(text)) form.getTextField(k).setText(v);
    // Einzelauswahl (Kästchen Name__Wert): Wert als Text statt Name, Zustand aus
    for (const k of [...Object.entries(radios).map(([n, v]) => `${n}__${v}`), ...checks]) {
      const f = form.getCheckBox(k).acroField;
      f.dict.set(PDFName.of('V'), PDFString.of('Yes'));
      for (const w of f.getWidgets()) w.dict.set(PDFName.of('AS'), PDFName.of('Off'));
    }
    // nur der Zustand des Widgets gesetzt, kein Wert
    for (const k of onlyState) {
      const f = form.getCheckBox(k).acroField;
      f.dict.delete(PDFName.of('V'));
      f.getWidgets()[0].dict.set(PDFName.of('AS'), PDFName.of('Yes'));
    }
    return pdf.save({ updateFieldAppearances: false });
  }
  it('Häkchen als Text, nur Zustand', async () => {
    const r = await parseIntakePdf(await appleStyle(
      { name: 'Test Person', groesse: '180', gewicht: '80', einwilligung_datum: '11.12.2026', einwilligung_name: 'Test Person' },
      { equipment: 'studio', ernaehrungsform: 'vegan', stress: '4', tracking: 'geschaetzt' },
      ['ziel_muskel', 'einwilligung'],
      ['geschlecht__f'],
    ));
    expect(r.profile).toMatchObject({ equipment: 'studio', dietForm: 'vegan', stress: 4, tracking: 'geschaetzt', sex: 'f' });
    expect(r.goal?.main).toBe('aufbau');
    expect(r.warnings.join(' ')).not.toContain('Einwilligung');
  });
  it('übliche Schreibweisen', () => {
    const r = intakeFromFields({ groesse: '1.77', schritte: '7 k', trainingsjahre: '4-5', schlaf: '7 bis 9', trainingstage: 'Di,mi,do,fr,So', mahlzeiten: '3' });
    expect(r.profile).toMatchObject({ heightCm: 177, stepsPerDay: 7000, trainingYears: 4.5, sleepHours: 8, trainingDaysPossible: 5, mealsPerDay: 3 });
    expect(r.warnings.filter(w => w.includes('übernommen'))).toHaveLength(4); // „7 k“ ist eindeutig, ohne Hinweis
    expect(intakeFromFields({ schritte: '8.500' }).profile.stepsPerDay).toBe(8500);
    expect(intakeFromFields({ trainingstage: 'so oft es geht' }).profile.trainingDaysPossible).toBeUndefined();
    expect(intakeFromFields({ trainingstage: '4' }).profile.trainingDaysPossible).toBe(4);
    const bad = intakeFromFields({ groesse: '17' });
    expect(bad.profile.heightCm).toBeUndefined();
    expect(bad.warnings[0]).toContain('Feld bleibt leer');
  });
});
