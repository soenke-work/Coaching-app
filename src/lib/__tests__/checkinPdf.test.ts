import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { checkInFromFields, generateCheckInPdf, parseCheckInPdf, pdfKind, weekDays, type WeekSheetInput } from '../checkinPdf';
import { readPdf } from '../pdfForm';
import { generateIntakePdf } from '../intake';

const sheet: WeekSheetInput = {
  coachName: 'Test', clientId: 'abc-123', clientName: 'Anna Beispiel', checkInDate: '2026-12-18', cycle: true,
  goals: { phaseLabel: 'Normaler Cut', kcal: 1834, proteinG: 130, fatG: 55, carbsG: 190, steps: 9000, sessions: 3, ratePct: -0.5, weightKg: 68.4 },
  note: 'Fokus diese Woche: Protein!',
};

async function filled(values: Record<string, string | boolean>) {
  const pdf = await PDFDocument.load(await generateCheckInPdf(sheet));
  const form = pdf.getForm();
  for (const [k, v] of Object.entries(values)) {
    if (v === true) form.getCheckBox(k).check();
    else if (/^(hunger|energie|leistung|zyklus|kfa_methode)$/.test(k)) form.getCheckBox(`${k}__${v}`).check();
    else form.getTextField(k).setText(v as string);
  }
  return pdf.save();
}

describe('Wochen-Check-in-PDF', () => {
  it('Woche endet am Check-in-Tag', () => {
    expect(weekDays('2026-12-18')).toEqual(['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
  });

  it('ausfüllen und einlesen ergibt einen Check-in', async () => {
    const v: Record<string, string | boolean> = {
      schlaf: '7,5', schritte_woche: '9.000', hunger: '3', energie: '4', leistung: 'besser', zyklus: 'luteal', taille: '76', notiz: 'Lief gut',
    };
    [68.6, 68.2, 68.4, 68.0, 68.1, 67.9, 68.0].forEach((w, i) => { v[`tag_gewicht_${i}`] = String(w).replace('.', ','); });
    for (let i = 0; i < 7; i++) {
      v[`tag_kcal_${i}`] = i < 5 ? '1.800' : '1.835';
      v[`tag_protein_${i}`] = '120';
      v[`tag_fett_${i}`] = '60';
      v[`tag_kh_${i}`] = i < 5 ? '180' : '190';
      if (i % 2 === 0) v[`tag_training_${i}`] = true;
    }
    const r = await parseCheckInPdf(await filled(v));
    expect(r.clientId).toBe('abc-123');
    expect(r.draft.date).toBe('2026-12-18');
    expect(r.draft.dailyWeightsKg).toHaveLength(7);
    expect(r.draft.avgKcal).toBe(1810); // (5×1800 + 2×1835)/7 = 1810
    expect(r.draft.avgProteinG).toBe(120);
    expect(r.draft.avgFatG).toBe(60);
    expect(r.draft.avgCarbsG).toBe(183);
    expect(r.draft.avgSteps).toBe(9000);
    expect(r.draft.trainingSessions).toBe(4);
    expect(r.draft.sleepHours).toBe(7.5);
    expect(r.draft).toMatchObject({ hunger: 3, energy: 4, performance: 'besser', cyclePhase: 'luteal', waistCm: 76, note: 'Lief gut' });
    expect(r.warnings).toEqual([]);
  });

  it('Hevy-Kunden: kein Häkchen „Training“ im Bogen, Schritte als Wochenschnitt', async () => {
    const pdf = await PDFDocument.load(await generateCheckInPdf({ ...sheet, hevy: true }));
    const names = pdf.getForm().getFields().map(f => f.getName());
    expect(names.some(n => n.startsWith('tag_training_'))).toBe(false);
    expect(names.some(n => n.startsWith('tag_schritte_'))).toBe(false);
    expect(names).toContain('schritte_woche');
    expect(checkInFromFields({ tag_schritte_0: '8000', tag_schritte_1: '10000' }).draft.avgSteps).toBe(9000); // alte Bögen
  });

  it('alte Bögen mit Häkchen „Ziel eingehalten“ lassen sich weiter einlesen', () => {
    const r = checkInFromFields({ tag_kcal_0: '1800', tag_kcalok_1: 'ja', tag_protein_0: '120', tag_proteinok_1: 'ja' }, 'coaching-checkin-v1 client:x checkin:2026-12-18 kcal:2000 protein:130');
    expect(r.draft.avgKcal).toBe(1900);
    expect(r.draft.avgProteinG).toBe(125);
    expect(r.warnings.some(w => w.includes('Ziel eingehalten'))).toBe(true);
  });

  it('fehlende Tage und unplausible Werte werden gemeldet', () => {
    const r = checkInFromFields({ tag_kcal_0: '2000', tag_kcal_1: '2100', tag_gewicht_0: '680', kfa: '20' }, 'coaching-checkin-v1 client:x checkin:2026-12-18 kcal:2000 protein:120');
    expect(r.draft.avgKcal).toBe(2050);
    expect(r.draft.dailyWeightsKg).toBeUndefined();
    expect(r.draft.bodyFatMethod).toBe('visual');
    expect(r.draft.trainingSessions).toBe(0);
    expect(r.warnings.join(' ')).toMatch(/an 5 Tagen keine Angabe/);
    expect(r.warnings.join(' ')).toMatch(/Gewicht Tag 1: „680“/);
  });

  it('erkennt die Art des Bogens', async () => {
    expect(pdfKind((await readPdf(await generateCheckInPdf(sheet))).keywords)).toBe('checkin');
    expect(pdfKind((await readPdf(await generateIntakePdf())).keywords)).toBe('fragebogen');
  });
});

describe('Wochen-Bogen mit Training und Messwoche', () => {
  const training = [{ day: 'Push', exercises: [{ exercise: 'Seitheben (Maschine)', target: '32,5 × 7 / 30 × 8', sets: 2 }, { exercise: 'Klimmzug', target: '9 Wdh.', sets: 1 }] }];
  it('Trainingssätze ausfüllen und einlesen', async () => {
    const pdf = await PDFDocument.load(await generateCheckInPdf({ ...sheet, training, measure: false }));
    const f = pdf.getForm();
    f.getTextField('tr_0_0').setText('32,5 x 7');
    f.getTextField('tr_0_1').setText('30x8');
    f.getTextField('tr_1_0').setText('10');
    expect(() => f.getTextField('taille')).toThrow();
    const r = await parseCheckInPdf(await pdf.save());
    expect(r.training).toEqual([
      { day: 'Push', exercise: 'Seitheben (Maschine)', sets: [{ kg: 32.5, reps: 7 }, { kg: 30, reps: 8 }] },
      { day: 'Push', exercise: 'Klimmzug', sets: [{ reps: 10 }] },
    ]);
  });
  it('mit Hevy nur Ziele, keine Felder', async () => {
    const pdf = await PDFDocument.load(await generateCheckInPdf({ ...sheet, training, hevy: true }));
    expect(pdf.getForm().getFields().some(x => x.getName().startsWith('tr_'))).toBe(false);
    expect(pdf.getForm().getTextField('taille')).toBeTruthy();
  });
  it('Schritte als „8k“', () => {
    const r = checkInFromFields({ tag_schritte_0: '8k', tag_schritte_1: '9 Tsd.', tag_schritte_2: '7.500' }, 'coaching-checkin-v1 client:x checkin:2026-12-18 kcal:2000 protein:120');
    expect(r.draft.avgSteps).toBeCloseTo(8167, 0);
  });
});

describe('Dateien für Kunden', () => {
  it('keine Web-Adresse in den Datei-Eigenschaften', async () => {
    for (const bytes of [await generateIntakePdf({ coachName: 'Test' }), await generateCheckInPdf(sheet)]) {
      const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
      const meta = [pdf.getProducer(), pdf.getCreator(), pdf.getTitle(), pdf.getSubject(), pdf.getAuthor()].join(' ');
      expect(meta).not.toMatch(/github|http/i);
    }
  });
});
