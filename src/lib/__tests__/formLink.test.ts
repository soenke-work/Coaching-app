import { describe, expect, it } from 'vitest';
import { encodePayload, decodePayload, formLink } from '../../form/link';
import { generateCheckInPdf, parseCheckInPdf, type WeekSheetInput } from '../checkinPdf';
import { fillPdf } from '../pdfForm';

const x: WeekSheetInput = {
  coachName: 'Coach', clientId: 'k1', clientName: 'AB', checkInDate: '2027-03-14', note: 'Mehr Gemüse 🥦',
  goals: { phaseLabel: 'Cut', kcal: 2000, proteinG: 150, fatG: 60, carbsG: 220, ratePct: -0.5, weightKg: 80 },
};

describe('Browser-Formular', () => {
  it('Link: Daten gehen verlustfrei hin und zurück, nur hinter dem #', async () => {
    const p = await encodePayload(x);
    expect(await decodePayload(p)).toEqual(x);
    const l = formLink('https://beispiel.de/bogen/#alt', 'w', p);
    expect(l.startsWith('https://beispiel.de/bogen/#w=')).toBe(true);
  });

  it('ausgefüllte PDF liest die App wie eine von Hand ausgefüllte', async () => {
    const pdf = await fillPdf(await generateCheckInPdf({ ...x, online: true }), {
      tag_gewicht_0: '80,4', tag_gewicht_1: '80,0', tag_kcal_1: '2000', tag_fett_1: '70', tag_kh_1: '210', schlaf: '7,5', hunger: '2', leistung: 'gleich', notiz: 'Alles gut 👍',
    });
    const r = await parseCheckInPdf(pdf);
    expect(r.clientId).toBe('k1');
    expect(r.draft.dailyWeightsKg).toEqual([80.4, 80]);
    expect(r.draft.avgFatG).toBe(70);
    expect(r.draft.avgCarbsG).toBe(210);
    expect(r.draft.sleepHours).toBe(7.5);
    expect(r.draft.hunger).toBe(2);
    expect(r.draft.performance).toBe('gleich');
    expect(r.draft.note).toBe('Alles gut');
  });
});
