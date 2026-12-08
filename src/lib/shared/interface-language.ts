import { offerReaderLanguage } from '@/lib/shared/reader-languages';

type MenuSectionId = 'api' | 'customize' | 'account' | 'words' | 'connected-apps' | 'storage' | 'about' | 'users' | 'access' | 'providers' | 'features' | 'limits' | 'maintenance';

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
  privacy: { en: 'Privacy', fr: 'Confidentialité', ar: 'الخصوصية' },
  general: { en: 'General', fr: 'Général', ar: 'عام' },
  admin: { en: 'Admin', fr: 'Administration', ar: 'الإدارة' },
  advanced: { en: 'Advanced', fr: 'Avancé', ar: 'متقدم' },
  about: { en: 'About', fr: 'À propos', ar: 'حول' },
  modelVoice: { en: 'Model & Voice', fr: 'Modèle et voix', ar: 'النموذج والصوت' },
  voice: { en: 'Voice', fr: 'Voix', ar: 'الصوت' },
  customize: { en: 'Customize', fr: 'Personnaliser', ar: 'تخصيص' },
  account: { en: 'Account', fr: 'Compte', ar: 'الحساب' },
  wordBank: { en: 'Word bank', fr: 'Banque de mots', ar: 'بنك الكلمات' },
  words: { en: 'Words', fr: 'Mots', ar: 'الكلمات' },
  connectedApps: { en: 'Connected apps', fr: 'Applications connectées', ar: 'التطبيقات المتصلة' },
  apps: { en: 'Apps', fr: 'Applications', ar: 'التطبيقات' },
  storage: { en: 'Storage', fr: 'Stockage', ar: 'التخزين' },
  libraryAndStorage: { en: 'Library and storage', fr: 'Bibliothèque et stockage', ar: 'المكتبة والتخزين' },
  library: { en: 'Library', fr: 'Bibliothèque', ar: 'المكتبة' },
  profile: { en: 'Profile', fr: 'Profil', ar: 'الملف' },
  users: { en: 'Users', fr: 'Utilisateurs', ar: 'المستخدمون' },
  access: { en: 'Access', fr: 'Accès', ar: 'الوصول' },
  providers: { en: 'Providers', fr: 'Fournisseurs', ar: 'المزوّدون' },
  features: { en: 'Features', fr: 'Fonctions', ar: 'الميزات' },
  limits: { en: 'Limits', fr: 'Limites', ar: 'الحدود' },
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
  signOut: { en: 'Sign out', fr: 'Se déconnecter', ar: 'تسجيل الخروج' },
  accountSettings: { en: 'Account settings', fr: 'Réglages du compte', ar: 'إعدادات الحساب' },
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
} as const;

export type InterfaceMessageKey = keyof typeof MESSAGES;

export const INTERFACE_MESSAGE_KEYS = Object.keys(MESSAGES) as InterfaceMessageKey[];

export function interfaceText(language: InterfaceLanguage, key: InterfaceMessageKey): string {
  return MESSAGES[key][language];
}

const SECTION_MESSAGE: Record<MenuSectionId, { label: InterfaceMessageKey; short: InterfaceMessageKey }> = {
  api: { label: 'modelVoice', short: 'voice' },
  customize: { label: 'customize', short: 'customize' },
  account: { label: 'account', short: 'account' },
  words: { label: 'wordBank', short: 'words' },
  'connected-apps': { label: 'connectedApps', short: 'apps' },
  storage: { label: 'storage', short: 'storage' },
  about: { label: 'about', short: 'about' },
  users: { label: 'users', short: 'users' },
  access: { label: 'access', short: 'access' },
  providers: { label: 'providers', short: 'providers' },
  features: { label: 'features', short: 'features' },
  limits: { label: 'limits', short: 'limits' },
  maintenance: { label: 'maintenance', short: 'maintenance' },
};

const DESKTOP_SECTION_MESSAGE: Partial<Record<MenuSectionId, { label: InterfaceMessageKey; short: InterfaceMessageKey }>> = {
  storage: { label: 'libraryAndStorage', short: 'library' },
  account: { label: 'profile', short: 'profile' },
};

export function settingsSectionText(
  language: InterfaceLanguage,
  id: MenuSectionId,
  installProfile: 'server' | 'desktop',
  field: 'label' | 'short',
): string {
  const desktop = installProfile === 'desktop' ? DESKTOP_SECTION_MESSAGE[id] : undefined;
  const key = (desktop ?? SECTION_MESSAGE[id])[field];
  return interfaceText(language, key);
}

export function settingsGroupText(language: InterfaceLanguage, label: string): string {
  if (label === 'General') return interfaceText(language, 'general');
  if (label === 'Admin') return interfaceText(language, 'admin');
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

export function interfaceSaveLabel(language: InterfaceLanguage, saving: boolean, count?: number): string {
  if (saving) return interfaceText(language, 'saving');
  const save = interfaceText(language, 'save');
  return count === undefined ? save : `${save} (${count})`;
}
