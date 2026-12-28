import { describe, expect, test } from 'vitest';
import {
  cleanTranslation,
  finishTranslatedPiece,
  joinTranslation,
  languageTokens,
  maxNewTokens,
  normalizeSourcePiece,
  outputTokenIds,
  splitTranslationText,
  translationSteps,
} from '../../src/inference/translation/text';

describe('built-in translator text', () => {
  test('routes French and Arabic through English with Opus-MT, and the rest directly', () => {
    const models = (source: 'en' | 'fr' | 'ar', target: 'en' | 'fr' | 'ar') => translationSteps('opus-mt', source, target).map((step) => step.model);
    expect(models('en', 'fr')).toEqual(['en-fr']);
    expect(models('ar', 'en')).toEqual(['ar-en']);
    expect(models('fr', 'ar')).toEqual(['fr-en', 'en-ar']);
    expect(models('ar', 'fr')).toEqual(['ar-en', 'en-fr']);
    expect(models('fr', 'fr')).toEqual([]);
    expect(languageTokens({ model: 'en-ar', source: 'en', target: 'ar' })).toEqual({ source: '>>ara<<', target: null });
    expect(languageTokens({ model: 'en-fr', source: 'en', target: 'fr' })).toEqual({ source: null, target: null });
  });

  test('uses NLLB-200 only where it is better, in one step with both languages named', () => {
    const models = (source: 'en' | 'fr' | 'ar', target: 'en' | 'fr' | 'ar') => translationSteps('nllb-200', source, target).map((step) => step.model);
    expect(translationSteps('nllb-200', 'fr', 'ar')).toEqual([{ model: 'nllb-200', source: 'fr', target: 'ar' }]);
    expect([models('ar', 'fr'), models('en', 'ar')]).toEqual([['nllb-200'], ['nllb-200']]);
    expect([models('en', 'fr'), models('fr', 'en'), models('ar', 'en')]).toEqual([['en-fr'], ['fr-en'], ['ar-en']]);
    expect(models('ar', 'ar')).toEqual([]);
    expect(languageTokens({ model: 'nllb-200', source: 'fr', target: 'ar' })).toEqual({ source: 'fra_Latn', target: 'arb_Arab' });
  });

  test('cuts a passage into sentences per line and joins it back', () => {
    const paragraphs = splitTranslationText("Je m'appelle Jessica. Je suis une fille!  « Et toi ? » Oui.\n\nهل أنت بخير؟ نعم");
    expect(paragraphs).toEqual([
      ["Je m'appelle Jessica.", 'Je suis une fille!', '« Et toi ? »', 'Oui.'],
      ['هل أنت بخير؟', 'نعم'],
    ]);
    expect(joinTranslation([['A.', 'B.'], [], ['C.']])).toBe('A. B.\nC.');
  });

  test('keeps a title or an initial with its name', () => {
    expect(splitTranslationText('M. Dupont est ici. Mme. Roy aussi.')).toEqual([['M. Dupont est ici.', 'Mme. Roy aussi.']]);
    expect(splitTranslationText('J. K. Rowling wrote it. Dr. Smith read it.')).toEqual([['J. K. Rowling wrote it.', 'Dr. Smith read it.']]);
  });

  test('keeps a quotation with the words that report it', () => {
    expect(splitTranslationText('« Entrez donc ! » lui ai-je répondu. Il entra.')).toEqual([['« Entrez donc ! » lui ai-je répondu.', 'Il entra.']]);
    expect(splitTranslationText('“Really?” she asked. “Yes!” He left.')).toEqual([['“Really?” she asked.', '“Yes!”', 'He left.']]);
    expect(splitTranslationText('hello there. how are you?')).toEqual([['hello there.', 'how are you?']]);
  });

  test('gives the models the plain punctuation they know', () => {
    expect(normalizeSourcePiece('« Il s’appelle\u00a0Yann »')).toBe('"Il s\'appelle Yann"');
    expect(normalizeSourcePiece('“Don’t go,” she said.')).toBe('"Don\'t go," she said.');
  });

  test('restores a dropped end mark and drops stray Arabic vowel marks', () => {
    expect(finishTranslatedPiece('Je vais bien.', 'أنا بخير', 'ar')).toBe('أنا بخير.');
    expect(finishTranslatedPiece('Tu viens ?', 'هل ستأتي', 'ar')).toBe('هل ستأتي؟');
    expect(finishTranslatedPiece('هل أنت هنا؟', 'Are you here', 'en')).toBe('Are you here?');
    expect(finishTranslatedPiece('She left.', '"Elle est partie."', 'fr')).toBe('"Elle est partie."');
    expect(finishTranslatedPiece('ma maison', 'my house', 'en')).toBe('my house');
    expect(finishTranslatedPiece('Hier soir, il est venu.', 'ليلة أمس،جاء.', 'ar')).toBe('ليلة أمس، جاء.');
    expect(finishTranslatedPiece('Nous visitons.', 'نحن نَزُورُ جدّتَنا عاماً ، نعم', 'ar')).toBe('نحن نزور جدتنا عاماً، نعم.');
  });

  test('drops the brackets subtitles put around Arabic names, unless the source has some', () => {
    expect(finishTranslatedPiece('Uncle Henry left.', 'رحل العم (هنري).', 'ar')).toBe('رحل العم هنري.');
    expect(finishTranslatedPiece('He left (early).', 'رحل (مبكراً).', 'ar')).toBe('رحل (مبكراً).');
  });

  test('cuts a run-on sentence at clauses, then at spaces', () => {
    const clauses = splitTranslationText(`${'a'.repeat(30)}, ${'b'.repeat(30)}, ${'c'.repeat(30)}`, 70);
    expect(clauses).toEqual([[`${'a'.repeat(30)}, ${'b'.repeat(30)},`, 'c'.repeat(30)]]);
    const words = splitTranslationText(Array.from({ length: 40 }, () => 'word').join(' '), 50);
    expect(words[0]!.every((piece) => piece.length <= 50)).toBe(true);
    expect(words[0]!.join(' ')).toBe(Array.from({ length: 40 }, () => 'word').join(' '));
    expect(splitTranslationText('x'.repeat(120), 50)[0]).toEqual(['x'.repeat(50), 'x'.repeat(50), 'x'.repeat(20)]);
  });

  test('keeps generated tokens up to the end, without padding or unknown pieces', () => {
    expect(outputTokenIds([59513, 12, 1, 40, 0, 77], { eos: 0, pad: 59513, unk: 1 })).toEqual([12, 40]);
    expect(cleanTranslation('>>ara<< ▁مرحبا   بك ')).toBe('مرحبا بك');
    expect(maxNewTokens(4)).toBe(16);
    expect(maxNewTokens(20)).toBe(40);
    expect(maxNewTokens(1_000)).toBe(512);
  });
});
