import type { InterfaceLanguage } from '@/lib/shared/interface-language';
import type { MilestoneKind, StudyLanguage, StudyMoment } from '@/lib/shared/study-progress';

type Text = Record<InterfaceLanguage, string>;
/** Arabic counts in six forms; English and French in two. `{n}` is the number. */
type Counted = Record<InterfaceLanguage, Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }>;

/** Words for the progress page, the library button, the daily review and the study exercises. */
const PROGRESS_TEXT = {
  progress: { en: 'Progress', fr: 'Progrès', ar: 'التقدّم' },
  openProgress: { en: 'Open progress', fr: 'Ouvrir les progrès', ar: 'فتح صفحة التقدّم' },
  closeProgress: { en: 'Close progress', fr: 'Fermer les progrès', ar: 'إغلاق صفحة التقدّم' },
  loadFailed: { en: 'Your progress could not be loaded.', fr: 'Impossible de charger vos progrès.', ar: 'تعذّر تحميل تقدّمك.' },
  retry: { en: 'Try again', fr: 'Réessayer', ar: 'إعادة المحاولة' },
  today: { en: 'Today', fr: 'Aujourd’hui', ar: 'اليوم' },
  goalMet: { en: 'Goal met', fr: 'Objectif atteint', ar: 'تحقّق الهدف' },
  dailyGoal: { en: 'Daily listening goal', fr: 'Objectif d’écoute quotidien', ar: 'هدف الاستماع اليومي' },
  goalOff: { en: 'No goal', fr: 'Aucun objectif', ar: 'بلا هدف' },
  goalNotSaved: { en: 'Could not save the goal.', fr: 'Impossible d’enregistrer l’objectif.', ar: 'تعذّر حفظ الهدف.' },
  listenedToday: { en: 'listened today', fr: 'd’écoute aujourd’hui', ar: 'من الاستماع اليوم' },
  streak: { en: 'Streak', fr: 'Série', ar: 'التتابع' },
  streakSafe: { en: 'Today counts. See you tomorrow.', fr: 'Aujourd’hui compte. À demain !', ar: 'احتُسب اليوم. إلى الغد!' },
  streakWaiting: {
    en: 'Listen for a minute or answer one word to count today.',
    fr: 'Écoutez une minute ou répondez à un mot pour que ce jour compte.',
    ar: 'استمع دقيقة أو أجب عن كلمة ليُحتسب اليوم.',
  },
  streakNone: {
    en: 'A day counts once you listen for a minute or answer one word.',
    fr: 'Un jour compte dès une minute d’écoute ou un mot répondu.',
    ar: 'يُحتسب اليوم بعد دقيقة استماع أو إجابة عن كلمة واحدة.',
  },
  restDaysHint: {
    en: 'If you miss a day, a rest day keeps your streak.',
    fr: 'Si vous manquez un jour, un jour de repos garde votre série.',
    ar: 'إذا فاتك يوم، يحفظ يوم الراحة تتابعك.',
  },
  counted: { en: 'counted', fr: 'compté', ar: 'محتسب' },
  notCounted: { en: 'nothing yet', fr: 'rien encore', ar: 'لا شيء بعد' },
  nothingThatDay: { en: 'no study', fr: 'pas d’étude', ar: 'لا دراسة' },
  restDay: { en: 'rest day', fr: 'jour de repos', ar: 'يوم راحة' },
  beforeMinutes: { en: 'counted before minutes were kept', fr: 'compté avant le suivi des minutes', ar: 'محتسب قبل تسجيل الدقائق' },
  history: { en: 'Your days', fr: 'Vos jours', ar: 'أيامك' },
  historyHint: {
    en: 'The last six months. Choose a day to see it.',
    fr: 'Les six derniers mois. Choisissez un jour pour le voir.',
    ar: 'الأشهر الستة الأخيرة. اختر يومًا لعرضه.',
  },
  daysStudied: { en: 'Days studied', fr: 'Jours d’étude', ar: 'أيام الدراسة' },
  timeListened: { en: 'Time listened', fr: 'Temps d’écoute', ar: 'مدة الاستماع' },
  rightAnswers: { en: 'Right answers', fr: 'Bonnes réponses', ar: 'إجابات صحيحة' },
  less: { en: 'Less', fr: 'Moins', ar: 'أقل' },
  more: { en: 'More', fr: 'Plus', ar: 'أكثر' },
  byLanguage: { en: 'By language', fr: 'Par langue', ar: 'حسب اللغة' },
  noLanguages: {
    en: 'Play a book and its language shows up here.',
    fr: 'Écoutez un livre et sa langue apparaîtra ici.',
    ar: 'شغّل كتابًا وستظهر لغته هنا.',
  },
  milestones: { en: 'Milestones', fr: 'Étapes', ar: 'محطات' },
  allReached: { en: 'Every milestone reached', fr: 'Toutes les étapes atteintes', ar: 'بلغت كل المحطات' },
  review: { en: 'Daily review', fr: 'Révision du jour', ar: 'المراجعة اليومية' },
  startReview: { en: 'Review', fr: 'Réviser', ar: 'مراجعة' },
  reviewMode: { en: 'How to review', fr: 'Comment réviser', ar: 'طريقة المراجعة' },
  typeMode: { en: 'Type', fr: 'Écrire', ar: 'كتابة' },
  cardsMode: { en: 'Cards', fr: 'Cartes', ar: 'بطاقات' },
  pickMode: { en: 'Pick', fr: 'Choisir', ar: 'اختيار' },
  blankMode: { en: 'Blank', fr: 'À trous', ar: 'فراغ' },
  quizMode: { en: 'Quiz mode', fr: 'Type de quiz', ar: 'نوع الاختبار' },
  missingWord: { en: 'Missing word', fr: 'Mot manquant', ar: 'الكلمة الناقصة' },
  mastered: { en: 'Mastered', fr: 'Acquis', ar: 'متقنة' },
  learning: { en: 'Learning', fr: 'En cours', ar: 'قيد التعلّم' },
  newWords: { en: 'New', fr: 'Nouveaux', ar: 'جديدة' },
  noWords: {
    en: 'Save a word from a book to start reviewing.',
    fr: 'Enregistrez un mot depuis un livre pour commencer à réviser.',
    ar: 'احفظ كلمة من كتاب لتبدأ المراجعة.',
  },
  nothingDue: { en: 'Nothing is due today.', fr: 'Rien à réviser aujourd’hui.', ar: 'لا شيء للمراجعة اليوم.' },
  openWordBank: { en: 'Open the word bank', fr: 'Ouvrir la banque de mots', ar: 'فتح بنك الكلمات' },
  translation: { en: 'Translation', fr: 'Traduction', ar: 'الترجمة' },
  playSentence: { en: 'Play this sentence', fr: 'Écouter cette phrase', ar: 'تشغيل هذه الجملة' },
  showAnswer: { en: 'Show answer', fr: 'Voir la réponse', ar: 'إظهار الإجابة' },
  knewIt: { en: 'I knew it', fr: 'Je savais', ar: 'عرفتها' },
  notYet: { en: 'Not yet', fr: 'Pas encore', ar: 'ليس بعد' },
  check: { en: 'Check', fr: 'Vérifier', ar: 'تحقّق' },
  next: { en: 'Next', fr: 'Suivant', ar: 'التالي' },
  done: { en: 'Done', fr: 'Terminé', ar: 'تم' },
  correct: { en: 'Correct.', fr: 'Correct.', ar: 'صحيح.' },
  answerNotSaved: { en: 'Could not save this answer.', fr: 'Impossible d’enregistrer cette réponse.', ar: 'تعذّر حفظ هذه الإجابة.' },
  noSavedWords: { en: 'No saved words in this section.', fr: 'Aucun mot enregistré dans cette section.', ar: 'لا كلمات محفوظة في هذا القسم.' },
  noHighlight: { en: 'No highlight to quiz.', fr: 'Aucun surlignage pour le quiz.', ar: 'لا تظليل لاختباره.' },
  selectFirst: { en: 'Select some text first.', fr: 'Sélectionnez d’abord du texte.', ar: 'حدّد نصًا أولًا.' },
  selectHint: { en: 'Select text in the book first', fr: 'Sélectionnez d’abord du texte dans le livre', ar: 'حدّد نصًا في الكتاب أولًا' },
  thisBook: { en: 'This book', fr: 'Ce livre', ar: 'هذا الكتاب' },
  highlight: { en: 'Highlight', fr: 'Surlignage', ar: 'تظليل' },
  dictationHint: {
    en: 'Type the sentence you just heard. Replay it as often as you like.',
    fr: 'Écrivez la phrase que vous venez d’entendre. Réécoutez-la autant que vous voulez.',
    ar: 'اكتب الجملة التي سمعتها. أعد تشغيلها كما تشاء.',
  },
  dictationField: { en: 'Type what you heard', fr: 'Écrivez ce que vous avez entendu', ar: 'اكتب ما سمعته' },
  dictationMatches: { en: 'Matches.', fr: 'C’est exact.', ar: 'مطابقة.' },
  dictationMissed: {
    en: 'Not yet. Accents and Arabic letters count.',
    fr: 'Pas encore. Les accents et les lettres arabes comptent.',
    ar: 'ليس بعد. الحركات الفرنسية والحروف العربية مهمة.',
  },
  showSentence: { en: 'Show the sentence', fr: 'Afficher la phrase', ar: 'إظهار الجملة' },
  yourSentence: { en: 'Your sentence', fr: 'Votre phrase', ar: 'جملتك' },
  words: { en: 'Words', fr: 'Mots', ar: 'الكلمات' },
  inOrder: { en: 'In order.', fr: 'Dans l’ordre.', ar: 'الترتيب صحيح.' },
  notInOrder: { en: 'Not the original order.', fr: 'Ce n’est pas l’ordre d’origine.', ar: 'ليس الترتيب الأصلي.' },
  selection: { en: 'Selection', fr: 'Sélection', ar: 'التحديد' },
} as const satisfies Record<string, Text>;

export type ProgressTextKey = keyof typeof PROGRESS_TEXT;

export function progressText(language: InterfaceLanguage, key: ProgressTextKey): string {
  return PROGRESS_TEXT[key][language];
}

const COUNTED = {
  days: {
    en: { one: '{n} day', other: '{n} days' },
    fr: { one: '{n} jour', other: '{n} jours' },
    ar: { zero: '{n} يوم', one: 'يوم واحد', two: 'يومان', few: '{n} أيام', many: '{n} يومًا', other: '{n} يوم' },
  },
  /** After the number alone, set large. */
  dayUnit: {
    en: { one: 'day', other: 'days' },
    fr: { one: 'jour', other: 'jours' },
    ar: { zero: 'يوم', one: 'يوم', two: 'يوم', few: 'أيام', many: 'يومًا', other: 'يوم' },
  },
  minutes: {
    en: { other: '{n} min' },
    fr: { other: '{n} min' },
    ar: { one: 'دقيقة واحدة', two: 'دقيقتان', few: '{n} دقائق', other: '{n} دقيقة' },
  },
  hours: {
    en: { one: '{n} hour', other: '{n} hours' },
    fr: { one: '{n} heure', other: '{n} heures' },
    ar: { one: 'ساعة واحدة', two: 'ساعتان', few: '{n} ساعات', other: '{n} ساعة' },
  },
  hoursShort: {
    en: { other: '{n} h' },
    fr: { other: '{n} h' },
    ar: { other: '{n} س' },
  },
  answers: {
    en: { one: '{n} answer', other: '{n} answers' },
    fr: { one: '{n} réponse', other: '{n} réponses' },
    ar: { one: 'إجابة واحدة', two: 'إجابتان', few: '{n} إجابات', other: '{n} إجابة' },
  },
  rightAnswers: {
    en: { one: '{n} right answer', other: '{n} right answers' },
    fr: { one: '{n} bonne réponse', other: '{n} bonnes réponses' },
    ar: { one: 'إجابة صحيحة واحدة', two: 'إجابتان صحيحتان', few: '{n} إجابات صحيحة', other: '{n} إجابة صحيحة' },
  },
  dayStreak: {
    en: { other: '{n}-day streak' },
    fr: { one: 'série de {n} jour', other: 'série de {n} jours' },
    ar: { one: 'تتابع يوم واحد', two: 'تتابع يومين', few: 'تتابع {n} أيام', many: 'تتابع {n} يومًا', other: 'تتابع {n} يوم' },
  },
  best: {
    en: { one: 'Best: {n} day', other: 'Best: {n} days' },
    fr: { one: 'Record : {n} jour', other: 'Record : {n} jours' },
    ar: { one: 'الأفضل: يوم واحد', two: 'الأفضل: يومان', few: 'الأفضل: {n} أيام', many: 'الأفضل: {n} يومًا', other: 'الأفضل: {n} يوم' },
  },
  restDaysReady: {
    en: { zero: 'No rest day ready', one: '{n} rest day ready', other: '{n} rest days ready' },
    fr: { one: '{n} jour de repos prêt', other: '{n} jours de repos prêts' },
    ar: { one: 'يوم راحة واحد جاهز', two: 'يوما راحة جاهزان', few: '{n} أيام راحة جاهزة', other: '{n} يوم راحة جاهز' },
  },
  nextRestDay: {
    en: { one: 'Next rest day after {n} more day', other: 'Next rest day after {n} more days' },
    fr: { one: 'Prochain jour de repos après {n} jour de plus', other: 'Prochain jour de repos après {n} jours de plus' },
    ar: { one: 'يوم الراحة القادم بعد يوم آخر', two: 'يوم الراحة القادم بعد يومين آخرين', few: 'يوم الراحة القادم بعد {n} أيام أخرى', other: 'يوم الراحة القادم بعد {n} يومًا آخر' },
  },
  wordsDue: {
    en: { one: '{n} word is due.', other: '{n} words are due.' },
    fr: { one: '{n} mot à réviser.', other: '{n} mots à réviser.' },
    ar: { one: 'كلمة واحدة للمراجعة.', two: 'كلمتان للمراجعة.', few: '{n} كلمات للمراجعة.', other: '{n} كلمة للمراجعة.' },
  },
  left: {
    en: { other: '{n} left' },
    fr: { one: '{n} restant', other: '{n} restants' },
    ar: { one: 'بقيت واحدة', two: 'بقيت اثنتان', few: 'بقيت {n}', other: 'بقيت {n}' },
  },
} as const satisfies Record<string, Counted>;

const pluralRules: Record<InterfaceLanguage, Intl.PluralRules> = {
  en: new Intl.PluralRules('en'),
  fr: new Intl.PluralRules('fr'),
  ar: new Intl.PluralRules('ar'),
};
const LOCALES: Record<InterfaceLanguage, string> = { en: 'en', fr: 'fr', ar: 'ar-u-nu-latn' };

export function progressNumber(language: InterfaceLanguage, value: number, fractionDigits = 0): string {
  return new Intl.NumberFormat(LOCALES[language], { maximumFractionDigits: fractionDigits }).format(value);
}

export function progressCount(language: InterfaceLanguage, key: keyof typeof COUNTED, count: number): string {
  const forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string } = COUNTED[key][language];
  const template = forms[pluralRules[language].select(count)] ?? forms.other;
  return template.replace('{n}', progressNumber(language, count));
}

/** Listening time as minutes under an hour, then hours and minutes. */
export function listeningTime(language: InterfaceLanguage, seconds: number): string {
  if (seconds > 0 && seconds < 60) return language === 'ar' ? 'أقل من دقيقة' : '<1 min';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return progressCount(language, 'minutes', minutes);
  const hours = progressCount(language, 'hoursShort', Math.floor(minutes / 60));
  return minutes % 60 === 0 ? hours : `${hours} ${progressNumber(language, minutes % 60)} ${language === 'ar' ? 'د' : 'min'}`;
}

/** Today's listening against the goal, such as "12 of 20 min". */
export function goalProgressText(language: InterfaceLanguage, heardMinutes: number, goalMinutes: number): string {
  if (language === 'fr') return `${heardMinutes} sur ${goalMinutes} min`;
  if (language === 'ar') return `${heardMinutes} من ${progressCount('ar', 'minutes', goalMinutes)}`;
  return `${heardMinutes} of ${goalMinutes} min`;
}

export function scoreText(language: InterfaceLanguage, correct: number, asked: number): string {
  if (language === 'fr') return `${correct} sur ${asked}`;
  if (language === 'ar') return `${correct} من ${asked}`;
  return `${correct} of ${asked}`;
}

export function reviewFinishedText(language: InterfaceLanguage, correct: number, asked: number): string {
  const score = scoreText(language, correct, asked);
  if (language === 'fr') return `Révision terminée : ${score}.`;
  if (language === 'ar') return `انتهت المراجعة: ${score}.`;
  return `Review finished: ${score}.`;
}

export function missedText(language: InterfaceLanguage, answer: string): string {
  // The answer may run the other way from the sentence around it.
  const isolated = `\u2068${answer}\u2069`;
  return { en: `Not yet. Answer: ${isolated}`, fr: `Pas encore. Réponse : ${isolated}`, ar: `ليس بعد. الإجابة: ${isolated}` }[language];
}

const STUDY_LANGUAGE_TEXT: Record<StudyLanguage, Text> = {
  en: { en: 'English', fr: 'Anglais', ar: 'الإنجليزية' },
  fr: { en: 'French', fr: 'Français', ar: 'الفرنسية' },
  ar: { en: 'Arabic', fr: 'Arabe', ar: 'العربية' },
  other: { en: 'Other or earlier', fr: 'Autres ou avant', ar: 'أخرى أو سابقة' },
};

export function studyLanguageText(language: InterfaceLanguage, studied: StudyLanguage): string {
  return STUDY_LANGUAGE_TEXT[studied][language];
}

const MILESTONE_TEXT: Record<MilestoneKind, Text> = {
  listening: { en: 'Listening', fr: 'Écoute', ar: 'الاستماع' },
  answers: { en: 'Right answers', fr: 'Bonnes réponses', ar: 'إجابات صحيحة' },
  streak: { en: 'Best streak', fr: 'Meilleure série', ar: 'أفضل تتابع' },
};

export function milestoneTitle(language: InterfaceLanguage, kind: MilestoneKind): string {
  return MILESTONE_TEXT[kind][language];
}

/** A mark with its unit, such as "10 hours". */
export function milestoneMark(language: InterfaceLanguage, kind: MilestoneKind, mark: number): string {
  if (kind === 'listening') return progressCount(language, 'hours', mark);
  if (kind === 'answers') return progressCount(language, 'rightAnswers', mark);
  return progressCount(language, 'days', mark);
}

/** The note shown when a goal or milestone is reached. */
export function studyMomentText(language: InterfaceLanguage, moment: StudyMoment): string {
  if (moment.kind === 'goal') {
    return `${progressText(language, 'goalMet')}${language === 'fr' ? ' :' : ':'} ${progressCount(language, 'minutes', moment.minutes)}`;
  }
  const mark = moment.track === 'streak'
    ? progressCount(language, 'dayStreak', moment.mark)
    : moment.track === 'listening'
      ? `${progressCount(language, 'hours', moment.mark)} ${{ en: 'listened', fr: 'd’écoute', ar: 'من الاستماع' }[language]}`
      : progressCount(language, 'rightAnswers', moment.mark);
  return { en: `Milestone: ${mark}`, fr: `Étape : ${mark}`, ar: `محطة جديدة: ${mark}` }[language];
}

function atNoonUtc(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

export function progressDate(language: InterfaceLanguage, day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(LOCALES[language], { ...options, timeZone: 'UTC' }).format(atNoonUtc(day));
}
