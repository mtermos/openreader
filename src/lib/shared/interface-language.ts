import { offerReaderLanguage } from '@/lib/shared/reader-languages';

type MenuSectionId = 'api' | 'customize' | 'account' | 'words' | 'connected-apps' | 'storage' | 'about' | 'providers' | 'features' | 'maintenance';

export type InterfaceLanguage = 'en' | 'fr' | 'ar';

/** Menus, buttons, settings, and the library. A book's narration language is separate. */
export function normalizeInterfaceLanguage(value: unknown): InterfaceLanguage {
  const offered = typeof value === 'string' ? offerReaderLanguage(value) : null;
  if (offered === 'en' || offered === 'fr' || offered === 'ar') return offered;
  return 'en';
}

export function interfaceDirection(language: InterfaceLanguage): 'ltr' | 'rtl' {
  return language === 'ar' ? 'rtl' : 'ltr';
}

const MESSAGES = {
  settings: { en: 'Settings', fr: 'Réglages', ar: 'الإعدادات' },
  closeSettings: { en: 'Close settings', fr: 'Fermer les réglages', ar: 'إغلاق الإعدادات' },
  changelog: { en: 'Changelog', fr: 'Nouveautés', ar: 'المستجدات' },
  general: { en: 'General', fr: 'Général', ar: 'عام' },
  advanced: { en: 'Advanced', fr: 'Avancé', ar: 'متقدم' },
  about: { en: 'About', fr: 'À propos', ar: 'حول' },
  modelVoice: { en: 'Model & Voice', fr: 'Modèle et voix', ar: 'النموذج والصوت' },
  voice: { en: 'Voice', fr: 'Voix', ar: 'الصوت' },
  customize: { en: 'Customize', fr: 'Personnaliser', ar: 'تخصيص' },
  wordBank: { en: 'Word bank', fr: 'Banque de mots', ar: 'بنك الكلمات' },
  words: { en: 'Words', fr: 'Mots', ar: 'الكلمات' },
  connectedApps: { en: 'Connected apps', fr: 'Applications connectées', ar: 'التطبيقات المتصلة' },
  apps: { en: 'Apps', fr: 'Applications', ar: 'التطبيقات' },
  libraryAndStorage: { en: 'Library and storage', fr: 'Bibliothèque et stockage', ar: 'المكتبة والتخزين' },
  library: { en: 'Library', fr: 'Bibliothèque', ar: 'المكتبة' },
  profile: { en: 'Profile', fr: 'Profil', ar: 'الملف' },
  providers: { en: 'Providers', fr: 'Fournisseurs', ar: 'المزوّدون' },
  features: { en: 'Features', fr: 'Fonctions', ar: 'الميزات' },
  maintenance: { en: 'Maintenance', fr: 'Maintenance', ar: 'الصيانة' },
  search: { en: 'Search', fr: 'Rechercher', ar: 'بحث' },
  searchDocuments: { en: 'Search documents', fr: 'Rechercher des documents', ar: 'البحث في المستندات' },
  cancel: { en: 'Cancel', fr: 'Annuler', ar: 'إلغاء' },
  view: { en: 'View', fr: 'Affichage', ar: 'العرض' },
  icons: { en: 'Icons', fr: 'Icônes', ar: 'أيقونات' },
  list: { en: 'List', fr: 'Liste', ar: 'قائمة' },
  gallery: { en: 'Gallery', fr: 'Galerie', ar: 'معرض' },
  sortBy: { en: 'Sort by', fr: 'Trier par', ar: 'الترتيب' },
  name: { en: 'Name', fr: 'Nom', ar: 'الاسم' },
  kind: { en: 'Kind', fr: 'Type', ar: 'النوع' },
  modified: { en: 'Modified', fr: 'Modifié', ar: 'التعديل' },
  size: { en: 'Size', fr: 'Taille', ar: 'الحجم' },
  author: { en: 'Author', fr: 'Auteur', ar: 'المؤلف' },
  opened: { en: 'Opened', fr: 'Ouvert', ar: 'الفتح' },
  order: { en: 'Order', fr: 'Ordre', ar: 'الاتجاه' },
  oldest: { en: 'Oldest', fr: 'Plus ancien', ar: 'الأقدم' },
  newest: { en: 'Newest', fr: 'Plus récent', ar: 'الأحدث' },
  smallest: { en: 'Smallest', fr: 'Plus petit', ar: 'الأصغر' },
  largest: { en: 'Largest', fr: 'Plus grand', ar: 'الأكبر' },
  az: { en: 'A → Z', fr: 'A → Z', ar: 'A → Z' },
  za: { en: 'Z → A', fr: 'Z → A', ar: 'Z → A' },
  status: { en: 'Status', fr: 'État', ar: 'الحالة' },
  anyStatus: { en: 'Any status', fr: 'Tous les états', ar: 'كل الحالات' },
  anyShort: { en: 'Any', fr: 'Tous', ar: 'الكل' },
  inProgress: { en: 'In progress', fr: 'En cours', ar: 'قيد القراءة' },
  notStarted: { en: 'Not started', fr: 'Pas commencé', ar: 'لم يبدأ' },
  iconSize: { en: 'Icon size', fr: 'Taille des icônes', ar: 'حجم الأيقونة' },
  filterByStatus: { en: 'Filter by reading status', fr: 'Filtrer par état de lecture', ar: 'تصفية حسب حالة القراءة' },
  reverseSort: { en: 'Reverse sort order', fr: 'Inverser le tri', ar: 'عكس الترتيب' },
  viewOptions: { en: 'View, sort, and filter options', fr: 'Affichage, tri et filtres', ar: 'العرض والترتيب والتصفية' },
  allDocuments: { en: 'All Documents', fr: 'Tous les documents', ar: 'كل المستندات' },
  recentlyOpened: { en: 'Recently Opened', fr: 'Ouverts récemment', ar: 'المفتوحة حديثًا' },
  kinds: { en: 'Kinds', fr: 'Types', ar: 'الأنواع' },
  folders: { en: 'Folders', fr: 'Dossiers', ar: 'المجلدات' },
  newFolder: { en: 'New Folder', fr: 'Nouveau dossier', ar: 'مجلد جديد' },
  removeAllFolders: { en: 'Remove All Folders', fr: 'Supprimer tous les dossiers', ar: 'حذف كل المجلدات' },
  noFolders: { en: 'No folders yet', fr: 'Aucun dossier', ar: 'لا مجلدات بعد' },
  folderActions: { en: 'Folder actions', fr: 'Actions du dossier', ar: 'إجراءات المجلد' },
  toggleSidebar: { en: 'Toggle sidebar', fr: 'Afficher ou masquer la barre latérale', ar: 'إظهار الشريط الجانبي أو إخفاؤه' },
  resizeSidebar: { en: 'Resize sidebar', fr: 'Redimensionner la barre latérale', ar: 'تغيير عرض الشريط الجانبي' },
  skipToContent: { en: 'Skip to main content', fr: 'Aller au contenu', ar: 'الانتقال إلى المحتوى' },
  menus: { en: 'Menus', fr: 'Menus', ar: 'القوائم' },
  interfaceLanguageHint: {
    en: 'Buttons, settings, and the library. The language of a book stays on that book.',
    fr: 'Les boutons, les réglages et la bibliothèque. La langue d’un livre reste celle du livre.',
    ar: 'الأزرار والإعدادات والمكتبة. لغة الكتاب تبقى على الكتاب.',
  },
  save: { en: 'Save', fr: 'Enregistrer', ar: 'حفظ' },
  saving: { en: 'Saving…', fr: 'Enregistrement…', ar: 'جارٍ الحفظ…' },
  discard: { en: 'Discard', fr: 'Annuler les changements', ar: 'تجاهل' },
  unsavedChanges: { en: 'Unsaved changes', fr: 'Modifications non enregistrées', ar: 'تغييرات غير محفوظة' },
  contents: { en: 'Contents', fr: 'Sommaire', ar: 'المحتويات' },
  bookmarks: { en: 'Bookmarks', fr: 'Signets', ar: 'العلامات' },
  highlights: { en: 'Highlights', fr: 'Surlignages', ar: 'التمييز' },
  findInBook: { en: 'Find in book', fr: 'Chercher dans le livre', ar: 'البحث في الكتاب' },
  searchResults: { en: 'Search results', fr: 'Résultats', ar: 'نتائج البحث' },
  chapters: { en: 'Chapters', fr: 'Chapitres', ar: 'الفصول' },
  noBookmarks: {
    en: 'No bookmarks yet. Choose Save bookmark from the ⋯ menu to save this location. Bookmarks do not color the text.',
    fr: 'Aucun signet. Choisissez Enregistrer le signet dans le menu ⋯ pour garder cet endroit. Les signets ne colorent pas le texte.',
    ar: 'لا علامات بعد. اختر حفظ العلامة من قائمة ⋯ للاحتفاظ بهذا الموضع. العلامات لا تلوّن النص.',
  },
  bookmarksFailed: { en: 'Bookmarks could not be loaded.', fr: 'Les signets n’ont pas pu être chargés.', ar: 'تعذر تحميل العلامات.' },
  bookmarkName: { en: 'Bookmark name', fr: 'Nom du signet', ar: 'اسم العلامة' },
  readingStatus: { en: 'Reading status', fr: 'État de lecture', ar: 'حالة القراءة' },
  documents: { en: 'Documents', fr: 'Documents', ar: 'المستندات' },
  backToDocuments: { en: 'Back to documents', fr: 'Retour aux documents', ar: 'العودة إلى المستندات' },
  play: { en: 'Play', fr: 'Lecture', ar: 'تشغيل' },
  pause: { en: 'Pause', fr: 'Pause', ar: 'إيقاف مؤقت' },
  cancelLoading: { en: 'Cancel playback loading', fr: 'Annuler la préparation', ar: 'إلغاء التجهيز' },
  preparingAudio: { en: 'Preparing audio…', fr: 'Préparation du son…', ar: 'جارٍ تجهيز الصوت…' },
  loadingAudio: { en: 'Loading audio…', fr: 'Chargement du son…', ar: 'جارٍ تحميل الصوت…' },
  loading: { en: 'Loading', fr: 'Chargement', ar: 'جارٍ التحميل' },
  playing: { en: 'Playing', fr: 'En lecture', ar: 'قيد التشغيل' },
  paused: { en: 'Paused', fr: 'En pause', ar: 'متوقف مؤقتًا' },
  repeatSentence: { en: 'Repeat sentence', fr: 'Répéter la phrase', ar: 'إعادة الجملة' },
  skipBackward: { en: 'Skip backward', fr: 'Phrase précédente', ar: 'الجملة السابقة' },
  skipForward: { en: 'Skip forward', fr: 'Phrase suivante', ar: 'الجملة التالية' },
  playbackPosition: { en: 'Playback position', fr: 'Position de lecture', ar: 'موضع التشغيل' },
  undoScrub: { en: 'Undo scrub', fr: 'Annuler le déplacement', ar: 'التراجع عن التمرير' },
  undo: { en: 'Undo', fr: 'Annuler', ar: 'تراجع' },
  undoScrubHint: { en: 'Return to where you were before scrubbing', fr: 'Revenir à l’endroit d’avant le déplacement', ar: 'العودة إلى الموضع قبل التمرير' },
  noReadableText: { en: 'No readable text', fr: 'Aucun texte à lire', ar: 'لا نص للقراءة' },
  sideBySide: { en: 'Side by side', fr: 'Côte à côte', ar: 'جنبًا إلى جنب' },
  hearTranslation: { en: 'Hear the translation', fr: 'Écouter la traduction', ar: 'سماع الترجمة' },
  stopHearing: { en: 'Stop', fr: 'Arrêter', ar: 'إيقاف' },
  keepTranslation: { en: 'Keep the whole book', fr: 'Garder tout le livre', ar: 'الاحتفاظ بالكتاب كله' },
  keepTranslationHint: {
    en: 'Translates the whole book in the background and keeps it as a copy',
    fr: 'Traduit tout le livre en arrière-plan et le garde comme copie',
    ar: 'يترجم الكتاب كله في الخلفية ويحتفظ به كنسخة',
  },
  sentenceNotTranslated: { en: 'This sentence could not be translated', fr: 'Cette phrase n’a pas pu être traduite', ar: 'تعذّرت ترجمة هذه الجملة' },
  splitLanguageUnknown: {
    en: 'Choose this book’s language (English, French or Arabic) in its settings to see a translation.',
    fr: 'Choisissez la langue de ce livre (anglais, français ou arabe) dans ses réglages pour voir une traduction.',
    ar: 'اختر لغة هذا الكتاب (الإنجليزية أو الفرنسية أو العربية) في إعداداته لعرض ترجمة.',
  },
  splitNoTarget: {
    en: 'Choose a target language in Settings → Word bank.',
    fr: 'Choisissez une langue cible dans Réglages → Banque de mots.',
    ar: 'اختر لغة الهدف في الإعدادات ← بنك الكلمات.',
  },
  dictate: { en: 'Dictate', fr: 'Dicter', ar: 'إملاء' },
  dictateLabel: { en: 'Dictate this sentence', fr: 'Dicter cette phrase', ar: 'إملاء هذه الجملة' },
  dictateHint: { en: 'Hide the text and type the sentence you just heard', fr: 'Masquer le texte et taper la phrase entendue', ar: 'أخفِ النص واكتب الجملة التي سمعتها' },
  rebuild: { en: 'Rebuild', fr: 'Recomposer', ar: 'إعادة التركيب' },
  rebuildLabel: { en: 'Rebuild this sentence', fr: 'Recomposer cette phrase', ar: 'إعادة تركيب هذه الجملة' },
  rebuildHint: { en: 'Put the words of this sentence back in order', fr: 'Remettre les mots de cette phrase dans l’ordre', ar: 'أعد كلمات هذه الجملة إلى ترتيبها' },
  sayIt: { en: 'Say it', fr: 'À vous', ar: 'قلها' },
  yourTurn: { en: 'Your turn', fr: 'À votre tour', ar: 'دورك' },
  sayItLabel: { en: 'Pause after each sentence', fr: 'Pause après chaque phrase', ar: 'توقف بعد كل جملة' },
  yourTurnLabel: { en: 'Your turn to say the sentence', fr: 'À vous de dire la phrase', ar: 'دورك لقول الجملة' },
  sayItHint: { en: 'Pause after each sentence so you can say it', fr: 'Une pause après chaque phrase pour la dire', ar: 'توقف بعد كل جملة لتقولها' },
  sleep: { en: 'Sleep', fr: 'Veille', ar: 'النوم' },
  sleepTimer: { en: 'Sleep timer', fr: 'Minuteur', ar: 'مؤقت النوم' },
  endOfChapter: { en: 'End of chapter', fr: 'Fin du chapitre', ar: 'نهاية الفصل' },
  turnOff: { en: 'Turn off', fr: 'Arrêter', ar: 'إيقاف' },
  saveWord: { en: 'Save word', fr: 'Enregistrer le mot', ar: 'حفظ الكلمة' },
  savePhrase: { en: 'Save phrase', fr: 'Enregistrer l’expression', ar: 'حفظ العبارة' },
  wordOrPhrase: { en: 'Word or phrase', fr: 'Mot ou expression', ar: 'كلمة أو عبارة' },
  study: { en: 'Study', fr: 'Étude', ar: 'الدراسة' },
  studyTools: { en: 'Study tools', fr: 'Outils d’étude', ar: 'أدوات الدراسة' },
  studyListen: { en: 'Listen', fr: 'Écouter', ar: 'الاستماع' },
  studyPractice: { en: 'Practice', fr: 'S’exercer', ar: 'التمرين' },
  studyEditions: { en: 'Editions', fr: 'Éditions', ar: 'الطبعات' },
  close: { en: 'Close', fr: 'Fermer', ar: 'إغلاق' },
  hearWord: { en: 'Hear word, then sentence', fr: 'Écouter le mot, puis la phrase', ar: 'سماع الكلمة ثم الجملة' },
  quiz: { en: 'Quiz', fr: 'Quiz', ar: 'اختبار' },
  quizChapter: { en: 'Quiz this chapter', fr: 'Quiz sur ce chapitre', ar: 'اختبار هذا الفصل' },
  quizHighlight: { en: 'Quiz a highlight', fr: 'Quiz sur un surlignage', ar: 'اختبار تظليل' },
  quizSelection: { en: 'Quiz the selection', fr: 'Quiz sur la sélection', ar: 'اختبار النص المحدد' },
  bookLanguages: { en: 'This book in other languages', fr: 'Ce livre dans d’autres langues', ar: 'هذا الكتاب بلغات أخرى' },
  originalLanguage: { en: 'original', fr: 'original', ar: 'الأصل' },
  translateInto: { en: 'Translate into', fr: 'Traduire en', ar: 'ترجمة إلى' },
  translateIntoNote: {
    en: 'Makes a copy of this book, translated paragraph by paragraph on this computer. You can keep reading meanwhile.',
    fr: 'Crée une copie de ce livre, traduite paragraphe par paragraphe sur cet ordinateur. Vous pouvez continuer à lire.',
    ar: 'ينشئ نسخة من هذا الكتاب مترجمة فقرة فقرة على هذا الحاسوب. يمكنك مواصلة القراءة في الأثناء.',
  },
  readFromHere: { en: 'Read from here', fr: 'Lire à partir d’ici', ar: 'القراءة من هنا' },
  translate: { en: 'Translate', fr: 'Traduire', ar: 'ترجمة' },
  translateFrom: { en: 'From', fr: 'De', ar: 'من' },
  translateTo: { en: 'To', fr: 'Vers', ar: 'إلى' },
  yourTranslation: { en: 'Translation', fr: 'Traduction', ar: 'الترجمة' },
  translationUnavailable: { en: 'Translation is unavailable right now.', fr: 'La traduction est indisponible pour le moment.', ar: 'الترجمة غير متاحة الآن.' },
  writeTranslation: { en: 'Write a translation.', fr: 'Écrivez une traduction.', ar: 'اكتب ترجمة.' },
  translationSaved: { en: 'Translation saved', fr: 'Traduction enregistrée', ar: 'تم حفظ الترجمة' },
  translationNotSaved: { en: 'Could not save this translation.', fr: 'Impossible d’enregistrer cette traduction.', ar: 'تعذّر حفظ هذه الترجمة.' },
  translationTooLong: {
    en: 'This passage is too long to save. Up to 1,000 characters can be saved.',
    fr: 'Ce passage est trop long pour être enregistré (1 000 caractères au maximum).',
    ar: 'هذا المقطع أطول من أن يُحفظ. يمكن حفظ 1000 حرف كحد أقصى.',
  },
  saveTranslation: { en: 'Save translation', fr: 'Enregistrer la traduction', ar: 'حفظ الترجمة' },
  copy: { en: 'Copy', fr: 'Copier', ar: 'نسخ' },
  copied: { en: 'Copied', fr: 'Copié', ar: 'تم النسخ' },
  translating: { en: 'Translating…', fr: 'Traduction…', ar: 'جارٍ الترجمة…' },
  translatorDownloading: { en: 'Getting the translator ready…', fr: 'Préparation du traducteur…', ar: 'جارٍ تجهيز المترجم…' },
  stopTranslating: { en: 'Stop translating', fr: 'Arrêter la traduction', ar: 'إيقاف الترجمة' },
  retryTranslation: { en: 'Try again', fr: 'Réessayer', ar: 'إعادة المحاولة' },
  pairEdition: { en: 'Pair another edition', fr: 'Associer une autre édition', ar: 'ربط طبعة أخرى' },
  openOtherEdition: { en: 'This chapter in the other edition', fr: 'Ce chapitre dans l’autre édition', ar: 'هذا الفصل في الطبعة الأخرى' },
  openSameParagraph: { en: 'This paragraph in', fr: 'Ce paragraphe en', ar: 'هذه الفقرة بـ' },
  openSameChapter: { en: 'This chapter in', fr: 'Ce chapitre en', ar: 'هذا الفصل بـ' },
  unpairEdition: { en: 'Leave this group of editions', fr: 'Retirer de ce groupe d’éditions', ar: 'إخراج من مجموعة الطبعات' },
  sameSense: { en: 'Same sense', fr: 'Même sens', ar: 'نفس المعنى' },
  clozeSheet: { en: 'Download a cloze sheet', fr: 'Télécharger une fiche à trous', ar: 'تنزيل ورقة فراغات' },
  minutes: { en: 'minutes', fr: 'minutes', ar: 'دقائق' },
  minute: { en: 'minute', fr: 'minute', ar: 'دقيقة' },
  readerSettings: { en: 'Reader Settings', fr: 'Réglages de lecture', ar: 'إعدادات القراءة' },
  documentSettings: { en: 'Document settings', fr: 'Réglages du document', ar: 'إعدادات المستند' },
  language: { en: 'Language', fr: 'Langue', ar: 'اللغة' },
  automaticLanguage: { en: 'Automatic', fr: 'Automatique', ar: 'تلقائي' },
  detectedLanguage: { en: 'Detected', fr: 'Détecté', ar: 'المكتشفة' },
  skipWhenReading: { en: 'Skip when reading aloud', fr: 'Ignorer à la lecture', ar: 'تخطي عند القراءة بصوت' },
  citations: { en: 'Citations', fr: 'Citations', ar: 'الاستشهادات' },
  skipCitations: { en: 'Skip citations', fr: 'Ignorer les citations', ar: 'تخطي الاستشهادات' },
  bracketedText: { en: 'Bracketed text', fr: 'Texte entre parenthèses', ar: 'النص بين الأقواس' },
  skipBracketed: { en: 'Skip bracketed text', fr: 'Ignorer le texte entre parenthèses', ar: 'تخطي النص بين الأقواس' },
  quotations: { en: 'Quotations', fr: 'Citations entre guillemets', ar: 'الاقتباسات' },
  speakQuotations: { en: 'Speak quotations in their own language', fr: 'Lire les citations dans leur langue', ar: 'قراءة الاقتباسات بلغتها' },
} as const;

export type InterfaceMessageKey = keyof typeof MESSAGES;

export const INTERFACE_MESSAGE_KEYS = Object.keys(MESSAGES) as InterfaceMessageKey[];

export function interfaceText(language: InterfaceLanguage, key: InterfaceMessageKey): string {
  return MESSAGES[key][language];
}

const SECTION_MESSAGE: Record<MenuSectionId, { label: InterfaceMessageKey; short: InterfaceMessageKey }> = {
  api: { label: 'modelVoice', short: 'voice' },
  customize: { label: 'customize', short: 'customize' },
  account: { label: 'profile', short: 'profile' },
  words: { label: 'wordBank', short: 'words' },
  'connected-apps': { label: 'connectedApps', short: 'apps' },
  storage: { label: 'libraryAndStorage', short: 'library' },
  about: { label: 'about', short: 'about' },
  providers: { label: 'providers', short: 'providers' },
  features: { label: 'features', short: 'features' },
  maintenance: { label: 'maintenance', short: 'maintenance' },
};

export function settingsSectionText(
  language: InterfaceLanguage,
  id: MenuSectionId,
  field: 'label' | 'short',
): string {
  return interfaceText(language, SECTION_MESSAGE[id][field]);
}

export function settingsGroupText(language: InterfaceLanguage, label: string): string {
  if (label === 'General') return interfaceText(language, 'general');
  if (label === 'Advanced') return interfaceText(language, 'advanced');
  if (label === 'About') return interfaceText(language, 'about');
  return label;
}

export function interfaceItemCount(language: InterfaceLanguage, count: number): string {
  if (language === 'fr') return count === 1 ? `${count} élément` : `${count} éléments`;
  if (language === 'ar') {
    if (count === 0) return 'لا عناصر';
    if (count === 1) return 'عنصر واحد';
    if (count === 2) return 'عنصران';
    if (count <= 10) return `${count} عناصر`;
    return `${count} عنصرًا`;
  }
  return count === 1 ? `${count} item` : `${count} items`;
}

export function interfaceUnsavedChanges(language: InterfaceLanguage, count?: number): string {
  if (count === undefined) return interfaceText(language, 'unsavedChanges');
  if (language === 'fr') return count === 1 ? '1 modification non enregistrée' : `${count} modifications non enregistrées`;
  if (language === 'ar') return count === 1 ? 'تغيير واحد غير محفوظ' : `${count} تغييرات غير محفوظة`;
  return `${count} unsaved change${count === 1 ? '' : 's'}`;
}

export function interfaceMinutes(language: InterfaceLanguage, count: number): string {
  if (language === 'ar') {
    if (count === 1) return 'دقيقة واحدة';
    if (count === 2) return 'دقيقتان';
    return count % 100 >= 3 && count % 100 <= 10 ? `${count} دقائق` : `${count} دقيقة`;
  }
  if (language === 'fr') return count === 1 ? '1 minute' : `${count} minutes`;
  return count === 1 ? '1 minute' : `${count} minutes`;
}

export function interfaceSaveLabel(language: InterfaceLanguage, saving: boolean, count?: number): string {
  if (saving) return interfaceText(language, 'saving');
  const save = interfaceText(language, 'save');
  return count === undefined ? save : `${save} (${count})`;
}
