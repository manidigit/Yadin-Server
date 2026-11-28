/**
 * Review flow views: Review Setup, Flashcard Study, Quiz Study, and Session Summary.
 */

import { el, formatDaysFa, formatFaNumber, speakSpanish } from '../core/dom.js';
import {
  buildQuizQuestion,
  getCardIntervalPreviews,
  getPromptAndAnswer,
} from '../core/reviewEngine.js';

const REVIEW_TYPES = [
  { id: 'FSRS', label: 'هوشمند FSRS' },
  { id: 'SM2', label: 'کلاسیک SM-2' },
  { id: 'DAILY', label: 'جعبه روزانه' },
  { id: 'WEEKLY', label: 'جعبه هفتگی' },
  { id: 'MONTHLY', label: 'جعبه ماهانه' },
  { id: 'LEARNED', label: 'تثبیت‌شده' },
  { id: 'RANDOM', label: 'تصادفی' },
];

const DIFFICULTY_LABELS = {
  ALL: 'همه سطوح',
  EASY: 'آسان',
  MEDIUM: 'متوسط',
  HARD: 'سخت',
  VERY_HARD: 'بسیار سخت',
};

export function renderReviewSetupView(ctx) {
  const { state, actions } = ctx;
  const setup = state.reviewSetup;
  const algo = state.settings.reviewAlgorithm || 'FSRS';

  const card = el('div', { className: 'card stack' },
    el('div', { className: 'row-between' },
      el('h2', { className: 'card-title', style: { margin: 0 } }, 'تنظیم جلسه مرور'),
      el('span', { className: 'badge badge-primary' }, `الگوریتم فعال: ${algo}`)
    ),

    el('div', { className: 'field' },
      el('label', {}, 'نوع مرور'),
      el('div', { className: 'chips' },
        ...REVIEW_TYPES.map((rt) =>
          el('button', {
            type: 'button',
            className: `chip ${setup.reviewType === rt.id ? 'active' : ''}`,
            onClick: () => { setup.reviewType = rt.id; actions.rerender(); },
          }, rt.label)
        )
      )
    ),

    el('div', { className: 'grid-2' },
      el('div', { className: 'field' },
        el('label', {}, 'حالت تمرین'),
        el('div', { className: 'chips' },
          el('button', {
            type: 'button',
            className: `chip ${setup.mode === 'FLASHCARD' ? 'active' : ''}`,
            onClick: () => { setup.mode = 'FLASHCARD'; actions.rerender(); },
          }, 'فلش‌کارت'),
          el('button', {
            type: 'button',
            className: `chip ${setup.mode === 'QUIZ' ? 'active' : ''}`,
            onClick: () => { setup.mode = 'QUIZ'; actions.rerender(); },
          }, 'کوییز ۴ گزینه‌ای')
        )
      ),
      el('div', { className: 'field' },
        el('label', {}, 'جهت کارت'),
        el('div', { className: 'chips' },
          el('button', {
            type: 'button',
            className: `chip ${setup.direction === 'NORMAL' ? 'active' : ''}`,
            onClick: () => { setup.direction = 'NORMAL'; actions.rerender(); },
          }, 'اسپانیایی ← فارسی'),
          el('button', {
            type: 'button',
            className: `chip ${setup.direction === 'REVERSE' ? 'active' : ''}`,
            onClick: () => { setup.direction = 'REVERSE'; actions.rerender(); },
          }, 'فارسی ← اسپانیایی')
        )
      )
    ),

    setup.mode === 'QUIZ' ? el('div', { className: 'field' },
      el('label', {}, 'سطح هوشمند گزینه‌های انحرافی کوییز'),
      el('div', { className: 'chips' },
        ...[
          { id: 'BEGINNER', label: 'مبتدی (گزینه‌های متمایز)' },
          { id: 'NORMAL', label: 'متعادل (پیشنهادی)' },
          { id: 'PROFESSIONAL', label: 'حرفه‌ای (گزینه‌های نزدیک)' },
        ].map((lvl) =>
          el('button', {
            type: 'button',
            className: `chip ${setup.quizLevel === lvl.id ? 'active' : ''}`,
            onClick: () => { setup.quizLevel = lvl.id; actions.rerender(); },
          }, lvl.label)
        )
      )
    ) : null,

    el('div', { className: 'grid-3' },
      el('div', { className: 'field' },
        el('label', { for: 'rs-scope' }, 'منبع واژگان'),
        el('select', {
          id: 'rs-scope',
          className: 'select',
          value: setup.scope,
          onChange: (e) => { setup.scope = e.target.value; },
        },
          el('option', { value: 'ALL', selected: setup.scope === 'ALL' }, 'همه واژگان (عمومی + شخصی)'),
          el('option', { value: 'GLOBAL', selected: setup.scope === 'GLOBAL' }, 'فقط بانک عمومی'),
          el('option', { value: 'PERSONAL', selected: setup.scope === 'PERSONAL' }, 'فقط واژگان شخصی من')
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'rs-cat' }, 'دسته‌بندی'),
        el('select', {
          id: 'rs-cat',
          className: 'select',
          value: setup.categoryId,
          onChange: (e) => { setup.categoryId = e.target.value; },
        },
          el('option', { value: 'ALL', selected: setup.categoryId === 'ALL' }, 'همه دسته‌بندی‌ها'),
          ...state.categories.map((cat) =>
            el('option', { value: cat.id, selected: setup.categoryId === cat.id },
              cat.scope === 'personal' ? `${cat.name} (شخصی)` : cat.name
            )
          )
        )
      ),
      el('div', { className: 'field' },
        el('label', { for: 'rs-diff' }, 'سطح دشواری'),
        el('select', {
          id: 'rs-diff',
          className: 'select',
          value: setup.difficultyFilter,
          onChange: (e) => { setup.difficultyFilter = e.target.value; },
        },
          ...Object.entries(DIFFICULTY_LABELS).map(([k, lbl]) =>
            el('option', { value: k, selected: setup.difficultyFilter === k }, lbl)
          )
        )
      )
    ),

    el('div', { className: 'field' },
      el('label', {}, `تعداد واژگان جلسه: ${formatFaNumber(setup.limit)}`),
      el('div', { className: 'chips' },
        ...[10, 20, 30, 50].map((n) =>
          el('button', {
            type: 'button',
            className: `chip ${setup.limit === n ? 'active' : ''}`,
            onClick: () => { setup.limit = n; actions.rerender(); },
          }, `${formatFaNumber(n)} واژه`)
        )
      )
    ),

    el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        onClick: () => actions.startSession(),
      }, 'شروع جلسه مرور'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => actions.navigate('home'),
      }, 'بازگشت به خانه')
    )
  );

  return card;
}

export function renderStudySessionView(ctx) {
  const { state, actions } = ctx;
  const session = state.activeSession;
  if (!session) return renderReviewSetupView(ctx);

  const idx = session.currentPosition;
  if (idx >= session.items.length) {
    return renderSessionSummaryView(ctx);
  }

  const item = session.items[idx];
  const concept = item.concept;
  const pct = Math.round((idx / Math.max(1, session.totalItems)) * 100);

  const header = el('div', { className: 'stack', style: { gap: '8px' } },
    el('div', { className: 'row-between' },
      el('span', { className: 'badge badge-primary' },
        `کارت ${formatFaNumber(idx + 1)} از ${formatFaNumber(session.totalItems)}`
      ),
      el('div', { className: 'row' },
        el('span', { className: 'badge' }, session.direction === 'NORMAL' ? 'اسپانیایی ← فارسی' : 'فارسی ← اسپانیایی'),
        el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          onClick: () => actions.abandonSession(),
        }, 'پایان جلسه')
      )
    ),
    el('div', { className: 'progress-track' },
      el('div', { className: 'progress-fill', style: { width: `${pct}%` } })
    )
  );

  if (session.mode === 'QUIZ') {
    return renderQuizBody(ctx, header, session, item, concept);
  }
  return renderFlashcardBody(ctx, header, session, item, concept);
}

function renderFlashcardBody(ctx, header, session, item, concept) {
  const { state, actions } = ctx;
  const { prompt, promptDir, answerList, spanishText } = getPromptAndAnswer(concept, session.direction);
  const revealed = Boolean(state.studyCardRevealed);
  const ls = state.learningMap.get(`${concept.id}:${session.direction}`) || null;
  const ds = state.difficultyMap.get(`${concept.id}:${session.direction}`) || null;
  const algo = (state.settings.reviewAlgorithm || 'FSRS').toUpperCase();
  const previews = getCardIntervalPreviews(ls, algo, Number(state.settings.desiredRetention || 0.90));

  const cardNode = el('div', {
    className: 'flashcard',
    role: 'button',
    tabindex: '0',
    onClick: () => {
      if (!revealed) {
        state.studyCardRevealed = true;
        actions.rerender();
      }
    },
  },
    el('div', { className: 'row-between', style: { width: '100%' } },
      el('div', { className: 'row' },
        el('span', { className: 'badge' }, concept.entryType || 'WORD'),
        el('span', { className: 'badge badge-warning' }, DIFFICULTY_LABELS[ds?.currentDifficulty || concept.defaultDifficulty || 'EASY']),
        concept.scope === 'personal' ? el('span', { className: 'badge badge-primary' }, 'شخصی') : null
      ),
      spanishText ? el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        title: 'تلفظ اسپانیایی',
        onClick: (e) => { e.stopPropagation(); speakSpanish(spanishText); },
      }, 'تلفظ 🔊') : null
    ),

    el('div', {
      className: `flashcard-prompt ${promptDir === 'ltr' ? 'es-text' : 'fa-text'}`,
    }, prompt),

    revealed
      ? el('div', { style: { width: '100%' } },
          el('div', { className: 'flashcard-divider' }),
          el('div', { className: 'translation-list' },
            ...answerList.map((row) =>
              el('div', { className: 'translation-item' },
                el('div', { className: `translation-item-main ${session.direction === 'REVERSE' ? 'es-text' : 'fa-text'}` }, row.text),
                row.note ? el('div', { className: 'translation-item-note' }, row.note) : null
              )
            )
          )
        )
      : el('p', { className: 'muted', style: { margin: '12px 0 0', fontSize: '0.88rem' } },
          'برای مشاهده پاسخ روی کارت ضربه بزنید یا کلید Space را بفشارید'
        )
  );

  let controls;
  if (!revealed) {
    controls = el('button', {
      type: 'button',
      className: 'btn btn-primary btn-block',
      onClick: () => { state.studyCardRevealed = true; actions.rerender(); },
    }, 'نمایش پاسخ');
  } else if (algo === 'YADIN' || algo === 'LEITNER') {
    controls = el('div', { className: 'rating-grid-2' },
      el('button', {
        type: 'button',
        className: 'rate-btn rate-again',
        onClick: () => actions.submitStudyAnswer('AGAIN'),
      }, 'نمی‌دانستم (۱)', el('span', { className: 'rate-sub' }, 'بازگشت به روزانه')),
      el('button', {
        type: 'button',
        className: 'rate-btn rate-easy',
        onClick: () => actions.submitStudyAnswer('GOOD'),
      }, 'بلد بودم (۲)', el('span', { className: 'rate-sub' }, 'ارتقا به مرحله بعد'))
    );
  } else {
    controls = el('div', { className: 'rating-grid-4' },
      el('button', {
        type: 'button',
        className: 'rate-btn rate-again',
        onClick: () => actions.submitStudyAnswer('AGAIN'),
      }, 'دوباره (۱)', el('span', { className: 'rate-sub' }, formatDaysFa(previews?.againDays || 1))),
      el('button', {
        type: 'button',
        className: 'rate-btn rate-hard',
        onClick: () => actions.submitStudyAnswer('HARD'),
      }, 'سخت (۲)', el('span', { className: 'rate-sub' }, formatDaysFa(previews?.hardDays || 1))),
      el('button', {
        type: 'button',
        className: 'rate-btn rate-good',
        onClick: () => actions.submitStudyAnswer('GOOD'),
      }, 'خوب (۳)', el('span', { className: 'rate-sub' }, formatDaysFa(previews?.goodDays || 2))),
      el('button', {
        type: 'button',
        className: 'rate-btn rate-easy',
        onClick: () => actions.submitStudyAnswer('EASY'),
      }, 'آسان (۴)', el('span', { className: 'rate-sub' }, formatDaysFa(previews?.easyDays || 4)))
    );
  }

  return el('div', { className: 'study-wrap' }, header, cardNode, controls);
}

function renderQuizBody(ctx, header, session, item, concept) {
  const { state, actions } = ctx;
  if (!state.currentQuizQuestion || state.currentQuizQuestion.itemId !== item.id) {
    const q = buildQuizQuestion(concept, state.allConcepts, session.direction, session.quizLevel || 'NORMAL');
    state.currentQuizQuestion = {
      ...q,
      itemId: item.id,
      selectedIndex: null,
    };
  }
  const q = state.currentQuizQuestion;
  const answered = q.selectedIndex !== null;

  const promptCard = el('div', { className: 'card', style: { textAlign: 'center', padding: '26px 20px' } },
    el('div', { className: 'row-between' },
      el('span', { className: 'badge badge-primary' }, `سطح: ${session.quizLevel || 'NORMAL'}`),
      q.spanishText ? el('button', {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        onClick: () => speakSpanish(q.spanishText),
      }, 'تلفظ 🔊') : null
    ),
    el('div', {
      className: `flashcard-prompt ${q.promptDir === 'ltr' ? 'es-text' : 'fa-text'}`,
    }, q.prompt)
  );

  const optionsNode = el('div', { className: 'quiz-options' },
    ...q.options.map((optText, i) => {
      let cls = 'quiz-option';
      if (answered) {
        if (i === q.correctIndex) cls += ' correct';
        else if (i === q.selectedIndex) cls += ' wrong';
      }
      return el('button', {
        type: 'button',
        className: cls,
        disabled: answered,
        onClick: () => actions.selectQuizOption(i),
      },
        el('span', { className: q.answerDir === 'ltr' ? 'es-text' : 'fa-text' }, optText),
        el('span', { className: 'badge' }, formatFaNumber(i + 1))
      );
    })
  );

  const nextBar = answered
    ? el('div', { className: 'card row-between' },
        el('strong', { style: { color: q.selectedIndex === q.correctIndex ? 'var(--success)' : 'var(--danger)' } },
          q.selectedIndex === q.correctIndex ? 'پاسخ صحیح!' : `پاسخ درست: ${q.answer}`
        ),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => actions.advanceQuizNext(),
        }, 'سؤال بعدی')
      )
    : null;

  return el('div', { className: 'study-wrap' }, header, promptCard, optionsNode, nextBar);
}

export function renderSessionSummaryView(ctx) {
  const { state, actions } = ctx;
  const summary = state.lastSessionSummary;
  if (!summary) {
    return el('div', { className: 'card empty-state' }, 'جلسه‌ای برای نمایش وجود ندارد.');
  }

  const acc = summary.total > 0 ? Math.round((summary.correct / summary.total) * 100) : 0;

  return el('div', { className: 'study-wrap' },
    el('div', { className: 'card card-hero', style: { textAlign: 'center', padding: '32px 22px' } },
      el('h2', { style: { margin: '0 0 8px' } }, 'جلسه مرور با موفقیت به پایان رسید'),
      el('div', { style: { fontSize: '2.6rem', fontWeight: 900, margin: '8px 0' } }, `${formatFaNumber(acc)}٪`),
      el('p', { className: 'muted', style: { margin: 0 } },
        `${formatFaNumber(summary.correct)} پاسخ صحیح از ${formatFaNumber(summary.total)} واژه`
      )
    ),

    summary.newlyUnlocked && summary.newlyUnlocked.length > 0
      ? el('div', { className: 'card stack' },
          el('h3', { className: 'card-title' }, 'دستاوردهای جدید بازشده'),
          ...summary.newlyUnlocked.map((ach) =>
            el('div', { className: 'row-between' },
              el('strong', {}, ach.titleFa),
              el('span', { className: 'badge badge-warning' }, ach.tier)
            )
          )
        )
      : null,

    el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        onClick: () => actions.startSession(),
      }, 'شروع جلسه جدید'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        onClick: () => actions.navigate('home'),
      }, 'بازگشت به داشبورد')
    )
  );
}
