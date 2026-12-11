import { describe, expect, it } from 'vitest';
import { countWeekdays, readNumber } from '../parseInput';
import { parseDate } from '../pdfForm';

const v = (raw: string, kind?: Parameters<typeof readNumber>[1]) => readNumber(raw, kind).value;

describe('Zahlen in üblichen Schreibweisen', () => {
  it('Größe', () => {
    for (const s of ['177', '177 cm', '1,77', '1.77', '1,77 m', '1m77', '1 m 77', 'ca. 177']) expect(v(s, 'groesse'), s).toBe(177);
    expect(v('1m8', 'groesse')).toBe(180);
  });
  it('Schritte und Kalorien', () => {
    for (const s of ['7000', '7.000', '7 000', '7k', '7 k', '7K', '7 Tsd.', '7 tausend', 'ca. 7000', '~7000', '7']) expect(v(s, 'schritte'), s).toBe(7000);
    expect(v('6-8k', 'schritte')).toBe(7000);
    expect(v('8,5k', 'schritte')).toBe(8500);
    for (const s of ['2000', '2.000', '2k', '2 Tsd', 'ca. 2000 kcal']) expect(v(s, 'kcal'), s).toBe(2000);
    expect(v('2,2', 'kcal')).toBe(2200);
  });
  it('Minuten und Stunden', () => {
    for (const s of ['90', '90 min', '90min.', '1,5 h', '1.5h', '1,5 Std.', '1h30', '1 h 30', '1:30', '1 Std 30 Min', '1,5 Stunden']) expect(v(s, 'minuten'), s).toBe(90);
    for (const s of ['7,5', '7.5', '7,5 h', '7:30', '7h30', '7-8', '7 bis 8', 'ca. 7,5 Std.', '450 min']) expect(v(s, 'stunden'), s).toBe(7.5);
  });
  it('Wochen, Jahre, Monate', () => {
    expect(v('8', 'wochen')).toBe(8);
    expect(v('2 Monate', 'wochen')).toBe(9);
    expect(v('1 Jahr', 'wochen')).toBe(52);
    expect(v('keine', 'wochen')).toBe(0);
    expect(v('nie', 'wochen')).toBe(0);
    expect(v('4-5', 'jahre')).toBe(4.5);
    expect(v('6 Monate', 'jahre')).toBe(0.5);
    expect(v('seit 2020', 'jahre')).toBe(new Date().getFullYear() - 2020);
    expect(v('2 Jahre', 'jahre')).toBe(2);
    expect(v('keine', 'jahre')).toBe(0);
    expect(v('1 Jahr', 'monate')).toBe(12);
    expect(v('8 Wochen', 'monate')).toBeCloseTo(1.8, 1);
  });
  it('Gewicht, Maße, Prozent', () => {
    for (const s of ['80,5', '80.5', '80,5 kg', '80,5kg', 'ca. 80,5']) expect(v(s), s).toBe(80.5);
    expect(v('15%')).toBe(15);
    expect(v('3x')).toBe(3);
    expect(v('3-4x', 'anzahl')).toBe(3.5);
    expect(v('keine', 'anzahl')).toBe(0);
  });
  it('unbekannt, leer, nicht lesbar', () => {
    for (const s of ['', '  ', '?', 'weiß nicht', 'keine Ahnung', 'k.A.', '-']) expect(readNumber(s, 'zahl'), s).toEqual({});
    expect(readNumber('viel', 'zahl').unreadable).toBe(true);
    expect(readNumber('keine', 'zahl').unreadable).toBe(true); // „keine“ ist nur bei Anzahl/Dauer eine 0
  });
  it('Hinweis nur bei Umrechnung', () => {
    expect(readNumber('80', 'zahl').note).toBeUndefined();
    expect(readNumber('8k', 'schritte').note).toBeUndefined();
    expect(readNumber('7-9', 'stunden').note).toContain('Mitte');
    expect(readNumber('1.77', 'groesse').note).toContain('177');
    expect(readNumber('7', 'schritte').note).toContain('7.000');
  });
});

describe('Wochentage zählen', () => {
  it('Listen, Bereiche, Wörter', () => {
    expect(countWeekdays('Di,mi,do,fr,So')).toBe(5);
    expect(countWeekdays('Mo-Fr')).toBe(5);
    expect(countWeekdays('Mo bis Mi und Sa')).toBe(4);
    expect(countWeekdays('Montag, Mittwoch, Freitag')).toBe(3);
    expect(countWeekdays('Mo., Mi., Fr.')).toBe(3);
    expect(countWeekdays('Fr-Mo')).toBe(4);
    expect(countWeekdays('täglich')).toBe(7);
    expect(countWeekdays('Wochenende')).toBe(2);
    expect(countWeekdays('Mo, Wochenende')).toBe(3);
    expect(countWeekdays('So')).toBe(1);
    expect(countWeekdays('so oft es geht')).toBeUndefined();
    expect(countWeekdays('4')).toBeUndefined();
  });
});

describe('Datum in üblichen Schreibweisen', () => {
  it('alle Formen ergeben dasselbe Datum', () => {
    for (const s of ['17.12.2004', '17.12.04', '17/12/2004', '17-12-2004', '17 12 2004', '17122004', '2004-12-17', '2004/12/17',
      '17. Dezember 2004', '17 Dez. 2004', '17 dez 04', 'geb. 17.12.2004', ' 17.12.2004 ', '17. 12. 2004']) expect(parseDate(s), s).toBe('2004-12-17');
    expect(parseDate('3. März 2026')).toBe('2026-03-03');
    expect(parseDate('3 Maerz 2026')).toBe('2026-03-03');
    expect(parseDate('1.5.95')).toBe('1995-05-01');
  });
  it('Unsinn bleibt leer', () => {
    for (const s of ['31.02.2004', '32.12.2004', '17.13.2004', 'Sommer', '2004']) expect(parseDate(s), s).toBeUndefined();
  });
});
