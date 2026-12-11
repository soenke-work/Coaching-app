import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { generateIntakePdf, intakeFromFields, parseDate, parseIntakePdf } from '../intake';

async function filled(values: Record<string, string | boolean>) {
  const pdf = await PDFDocument.load(await generateIntakePdf({ coachName: 'Test' }));
  const form = pdf.getForm();
  for (const [k, v] of Object.entries(values)) {
    if (v === true) form.getCheckBox(k).check();
    else if (k.match(/^(geschlecht|kfa_methode|kraft_intensitaet|equipment|gewicht_stabil|tracking|ernaehrungsform|stress|essstoerung|schwanger|zeit)$/)) form.getRadioGroup(k).select(v as string);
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
      essstoerung: 'nein', schwanger: 'nein', ziel_muskel: true, ziel_abnehmen: true, abnehmen_kg: '5',
      zeit: 'monate', monate: '6', wunsch_diet_breaks: true, sonstiges: 'Knie empfindlich',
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
    expect(r.goal).toMatchObject({ directions: ['muskel', 'abnehmen'], lossMode: 'kg', lossKg: 5, mode: 'monate', months: 6, wishes: ['diet_breaks'] });
    expect(r.notes).toMatch(/Knie/);
    expect(r.warnings).toEqual([]);
  });

  it('meldet fehlende Einwilligung und unlesbare Werte', () => {
    const r = intakeFromFields({ name: 'X', groesse: 'groß', gewicht: '500', ziel_abnehmen: 'ja', ziel_zunehmen: 'ja' });
    expect(r.warnings.join(' ')).toMatch(/Größe.*nicht lesbar/);
    expect(r.warnings.join(' ')).toMatch(/Gewicht.*unplausibel/);
    expect(r.warnings.join(' ')).toMatch(/Einwilligung/);
    expect(r.goal?.directions).toEqual(['abnehmen']);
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
