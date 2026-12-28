import { describe, expect, test } from 'vitest';
import * as progress from '@/lib/shared/progress-text';

const { goalProgressText, listeningTime, missedText, progressCount, progressDate, reviewFinishedText, scoreText, studyMomentText } = progress;

describe('progress text', () => {
  test('counts follow each language’s plural rules', () => {
    expect([1, 2].map((n) => progressCount('en', 'wordsDue', n))).toMatchInlineSnapshot(`
      [
        "1 word is due.",
        "2 words are due.",
      ]
    `);
    expect([0, 1, 2].map((n) => progressCount('fr', 'wordsDue', n))).toMatchInlineSnapshot(`
      [
        "0 mot à réviser.",
        "1 mot à réviser.",
        "2 mots à réviser.",
      ]
    `);
    expect([1, 2, 3, 11, 100].map((n) => progressCount('ar', 'wordsDue', n))).toMatchInlineSnapshot(`
      [
        "كلمة واحدة للمراجعة.",
        "كلمتان للمراجعة.",
        "3 كلمات للمراجعة.",
        "11 كلمة للمراجعة.",
        "100 كلمة للمراجعة.",
      ]
    `);
    expect((['en', 'fr', 'ar'] as const).flatMap((language) => [1, 2, 5, 12].map((n) => progressCount(language, 'dayUnit', n)))).toMatchInlineSnapshot(`
      [
        "day",
        "days",
        "days",
        "days",
        "jour",
        "jours",
        "jours",
        "jours",
        "يوم",
        "يوم",
        "أيام",
        "يومًا",
      ]
    `);
  });

  test('times, scores and dates read naturally', () => {
    const languages = ['en', 'fr', 'ar'] as const;
    expect(languages.map((language) => [0, 59, 60, 3600, 5400].map((seconds) => listeningTime(language, seconds)))).toMatchInlineSnapshot(`
      [
        [
          "0 min",
          "<1 min",
          "1 min",
          "1 h",
          "1 h 30 min",
        ],
        [
          "0 min",
          "<1 min",
          "1 min",
          "1 h",
          "1 h 30 min",
        ],
        [
          "0 دقيقة",
          "أقل من دقيقة",
          "دقيقة واحدة",
          "1 س",
          "1 س 30 د",
        ],
      ]
    `);
    expect(languages.map((language) => [
      goalProgressText(language, 7, 15), scoreText(language, 2, 3), reviewFinishedText(language, 2, 3), missedText(language, 'house'),
      progressDate(language, '2026-12-26', { weekday: 'long', day: 'numeric', month: 'long' }),
    ])).toMatchInlineSnapshot(`
      [
        [
          "7 of 15 min",
          "2 of 3",
          "Review finished: 2 of 3.",
          "Not yet. Answer: ⁨house⁩",
          "Saturday, December 26",
        ],
        [
          "7 sur 15 min",
          "2 sur 3",
          "Révision terminée : 2 sur 3.",
          "Pas encore. Réponse : ⁨house⁩",
          "samedi 26 décembre",
        ],
        [
          "7 من 15 دقيقة",
          "2 من 3",
          "انتهت المراجعة: 2 من 3.",
          "ليس بعد. الإجابة: ⁨house⁩",
          "السبت، 26 ديسمبر",
        ],
      ]
    `);
  });

  test('each moment has its own line', () => {
    expect((['en', 'fr', 'ar'] as const).map((language) => [
      studyMomentText(language, { kind: 'goal', minutes: 15 }),
      studyMomentText(language, { kind: 'milestone', track: 'listening', mark: 1 }),
      studyMomentText(language, { kind: 'milestone', track: 'answers', mark: 50 }),
      studyMomentText(language, { kind: 'milestone', track: 'streak', mark: 7 }),
    ])).toMatchInlineSnapshot(`
      [
        [
          "Goal met: 15 min",
          "Milestone: 1 hour listened",
          "Milestone: 50 right answers",
          "Milestone: 7-day streak",
        ],
        [
          "Objectif atteint : 15 min",
          "Étape : 1 heure d’écoute",
          "Étape : 50 bonnes réponses",
          "Étape : série de 7 jours",
        ],
        [
          "تحقّق الهدف: 15 دقيقة",
          "محطة جديدة: ساعة واحدة من الاستماع",
          "محطة جديدة: 50 إجابة صحيحة",
          "محطة جديدة: تتابع 7 أيام",
        ],
      ]
    `);
  });
});
