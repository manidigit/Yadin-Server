/**
 * Achievement catalog & tier evaluator (independent of language/direction).
 */

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'VOCABULARY', titleFa: 'دایره کلمات' },
  { id: 'STREAK', titleFa: 'مداومت روزانه' },
  { id: 'RETENTION', titleFa: 'حافظه بلندمدت' },
  { id: 'HARD_WORDS', titleFa: 'فاتح کلمات سخت' },
  { id: 'QUIZ', titleFa: 'تسلط بر کوییز' },
];

export const TIER_META = {
  BRONZE: { rank: 1, titleFa: 'برنز', color: '#CD7F32' },
  SILVER: { rank: 2, titleFa: 'نقره', color: '#9E9E9E' },
  GOLD: { rank: 3, titleFa: 'طلا', color: '#FFB300' },
  PLATINUM: { rank: 4, titleFa: 'پلاتین', color: '#00B0FF' },
};

export const ACHIEVEMENT_CATALOG = [
  { id: 'FIRST_TEN_WORDS', category: 'VOCABULARY', tier: 'BRONZE', threshold: 250, titleFa: 'شروع دایره کلمات', descFa: 'مرور ۲۵۰ واژه متمایز' },
  { id: 'VOCABULARY_BUILDER', category: 'VOCABULARY', tier: 'SILVER', threshold: 1500, titleFa: 'واژه‌ساز', descFa: 'مرور ۱٬۵۰۰ واژه متمایز' },
  { id: 'VOCABULARY_MASTER', category: 'VOCABULARY', tier: 'GOLD', threshold: 5000, titleFa: 'استاد کلمات', descFa: 'مرور ۵٬۰۰۰ واژه متمایز' },
  { id: 'VOCABULARY_LEGEND', category: 'VOCABULARY', tier: 'PLATINUM', threshold: 10000, titleFa: 'افسانه کلمات', descFa: 'مرور ۱۰٬۰۰۰ واژه متمایز' },

  { id: 'STREAK_3_DAYS', category: 'STREAK', tier: 'BRONZE', threshold: 7, titleFa: 'شعله آغازین', descFa: '۷ روز مطالعه پیوسته' },
  { id: 'STREAK_7_DAYS', category: 'STREAK', tier: 'SILVER', threshold: 30, titleFa: 'عادت پایدار', descFa: '۳۰ روز مطالعه پیوسته' },
  { id: 'STREAK_30_DAYS', category: 'STREAK', tier: 'GOLD', threshold: 100, titleFa: 'اراده آهنین', descFa: '۱۰۰ روز مطالعه پیوسته' },
  { id: 'STREAK_100_DAYS', category: 'STREAK', tier: 'PLATINUM', threshold: 365, titleFa: 'یک سال بی‌وقفه', descFa: '۳۶۵ روز مطالعه پیوسته' },

  { id: 'LONG_TERM_MEMORY', category: 'RETENTION', tier: 'BRONZE', threshold: 250, titleFa: 'حافظه پایدار برنز', descFa: '۲۵۰ واژه در مرحله تثبیت‌شده' },
  { id: 'RETENTION_SILVER', category: 'RETENTION', tier: 'SILVER', threshold: 1500, titleFa: 'حافظه پایدار نقره', descFa: '۱٬۵۰۰ واژه در مرحله تثبیت‌شده' },
  { id: 'RETENTION_GOLD', category: 'RETENTION', tier: 'GOLD', threshold: 5000, titleFa: 'حافظه پایدار طلا', descFa: '۵٬۰۰۰ واژه در مرحله تثبیت‌شده' },
  { id: 'RETENTION_PLATINUM', category: 'RETENTION', tier: 'PLATINUM', threshold: 10000, titleFa: 'حافظه پایدار پلاتین', descFa: '۱۰٬۰۰۰ واژه در مرحله تثبیت‌شده' },

  { id: 'HARD_MASTER', category: 'HARD_WORDS', tier: 'BRONZE', threshold: 10, titleFa: 'مبارز کلمات سخت', descFa: 'تسلط بر ۱۰ واژه بسیار سخت' },
  { id: 'HARD_SILVER', category: 'HARD_WORDS', tier: 'SILVER', threshold: 50, titleFa: 'شکارچی چالش‌ها', descFa: 'تسلط بر ۵۰ واژه بسیار سخت' },
  { id: 'HARD_GOLD', category: 'HARD_WORDS', tier: 'GOLD', threshold: 150, titleFa: 'فرمانده دشواری‌ها', descFa: 'تسلط بر ۱۵۰ واژه بسیار سخت' },
  { id: 'HARD_PLATINUM', category: 'HARD_WORDS', tier: 'PLATINUM', threshold: 500, titleFa: 'اسطوره کلمات سخت', descFa: 'تسلط بر ۵۰۰ واژه بسیار سخت' },

  { id: 'QUIZ_ACE', category: 'QUIZ', tier: 'BRONZE', threshold: 5, titleFa: 'آغازگر کوییز', descFa: '۵ جلسه کوییز کامل بدون خطا' },
  { id: 'QUIZ_SILVER', category: 'QUIZ', tier: 'SILVER', threshold: 20, titleFa: 'دقیق و تیزهوش', descFa: '۲۰ جلسه کوییز کامل بدون خطا' },
  { id: 'QUIZ_GOLD', category: 'QUIZ', tier: 'GOLD', threshold: 50, titleFa: 'قهرمان آزمون', descFa: '۵۰ جلسه کوییز کامل بدون خطا' },
  { id: 'QUIZ_PLATINUM', category: 'QUIZ', tier: 'PLATINUM', threshold: 100, titleFa: 'استاد مطلق کوییز', descFa: '۱۰۰ جلسه کوییز کامل بدون خطا' },
];

export const AchievementTierEvaluator = {
  /**
   * @param {Array<{achievementId: string, progress: number, unlockedAt: number|null}>} records
   */
  getTieredGroups(records) {
    const map = new Map();
    for (const r of records || []) {
      map.set(r.achievementId, r);
    }

    return ACHIEVEMENT_CATEGORIES.map((cat) => {
      const items = ACHIEVEMENT_CATALOG
        .filter((a) => a.category === cat.id)
        .sort((a, b) => TIER_META[a.tier].rank - TIER_META[b.tier].rank);

      const unlocked = items.filter((a) => {
        const rec = map.get(a.id);
        return rec && rec.unlockedAt != null;
      });
      const highestUnlocked = unlocked.length > 0 ? unlocked[unlocked.length - 1] : null;
      const nextTarget = items.find((a) => {
        const rec = map.get(a.id);
        return !rec || rec.unlockedAt == null;
      }) || null;

      const isMaxLevel = nextTarget === null && highestUnlocked !== null;
      const displayAchievement = nextTarget || highestUnlocked || items[0];
      const rec = map.get(displayAchievement.id);

      return {
        category: cat,
        currentTier: highestUnlocked ? highestUnlocked.tier : null,
        nextTier: nextTarget ? nextTarget.tier : null,
        displayAchievement,
        currentProgress: rec ? Number(rec.progress || 0) : 0,
        targetThreshold: displayAchievement.threshold,
        isMaxLevel,
      };
    });
  },
};
