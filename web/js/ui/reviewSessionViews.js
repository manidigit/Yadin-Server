/**
 * Active review session views: Flashcard Study, Quiz Study, Session Summary, and Related Panels.
 */

import { studySections } from '../domain/relatedReview.js';
import { getRemainingDailyQuota } from '../domain/subscriptionEntitlement.js';
import { todayDayString } from '../domain/clock.js';
import { el, formatDaysFa, formatFaNumber, speakSpanish, svgIcon } from '../core/dom.js';
import {
  buildQuizQuestion,
  extractConceptTexts,
  getCardIntervalPreviews,
  getPromptAndAnswer,
  RELATION_TYPE_LABELS,
  resolveEffectiveAlgorithm,
  resolveStudyNavItems,
  resolveStudyProgressPercent,
} from '../core/reviewEngine.js';

const DIFFICULTY_LABELS = {
  ALL: 'همه سطوح',
  EASY: 'آسان',
  MEDIUM: 'متوسط',
  HARD: 'سخت',
  VERY_HARD: 'خیلی سخت',
};

export function resolveCategoryName(categories, concept) {
  if (!concept) return null;
  const targetId = concept.categoryId || (Array.isArray(concept.categoryIds) ? concept.categoryIds[0] : null);
  if (!targetId) return null;
  const found = (categories || []).find((c) => c.id === targetId);
  return found ? found.name : null;
}

export function sectionHeader(title, iconName, toneClass, rightExtra = null) {
  return el('div', { className: 'section-head' },
    el('div', { className: 'section-head-main' },
      el('span', { className: `section-icon-circle ${toneClass}` }, svgIcon(iconName, 20)),
      el('h3', { className: 'section-title' }, title)
    ),
    rightExtra
  );
}

const RATING_LABELS_FA = {
  AGAIN: 'نیاز به مرور بیشتر',
  HARD: 'سخت',
  GOOD: 'خوب',
  EASY: 'آسان',
};

function scheduleStudyStripAutoScroll(stripEl) {
  if (!stripEl || typeof stripEl.querySelector !== 'function') return;
  const runScroll = () => {
    const activePill = stripEl.querySelector('.study-nav-pill.current');
    if (!activePill || typeof stripEl.getBoundingClientRect !== 'function' || typeof activePill.getBoundingClientRect !== 'function') {
      return;
    }
    const stripRect = stripEl.getBoundingClientRect();
    const pillRect = activePill.getBoundingClientRect();
    if (!stripRect.width || !pillRect.width) return;
    const delta = (pillRect.left + pillRect.width / 2) - (stripRect.left + stripRect.width / 2);
    if (Math.abs(delta) > 4 && typeof stripEl.scrollBy === 'function') {
      stripEl.scrollBy({ left: delta, behavior: 'smooth' });
    }
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(runScroll);
  } else if (typeof queueMicrotask === 'function') {
    queueMicrotask(runScroll);
  }
}

/**
 * Shared standardized study session header + progress bar + auto-scrolling numbered navigation strip
 * used identically across Flashcard & Quiz and across both review directions.
 */
export function renderStudySessionHeader(ctx, session, item, concept) {
  const { state, actions } = ctx;
  const idx = session.currentPosition;
  const entitlement = actions?.getCurrentEntitlement?.() || state.subscriptionEntitlement || null;
  if (item && !item.displayedAtCaptured) {
    item.displayedAtCaptured = true;
    item.displayedQuotaDay = entitlement?.quotaDay || session.quotaDay || todayDayString();
    item.displayedEntitlementTier = entitlement
      ? (entitlement.isFullAccess === false ? 'BASIC' : 'FULL')
      : (session.entitlementTier || null);
  }
  const quota = getRemainingDailyQuota(entitlement, state.historyRows);
  const pct = resolveStudyProgressPercent(idx, session.totalItems);
  const navItems = resolveStudyNavItems(session);
  const progressPrefix = session.mode === 'QUIZ' ? 'سؤال' : 'کارت';

  const stripEl = el('div', {
    className: 'study-nav-strip',
    role: 'navigation',
    'aria-label': 'نوار شماره‌دار جلسه مرور',
  },
    ...navItems.map((nav) =>
      el('button', {
        type: 'button',
        className: `study-nav-pill ${nav.status}${nav.isCurrent ? ' current' : ''}`,
        dataset: { navIndex: String(nav.index) },
        'aria-current': nav.isCurrent ? 'step' : null,
        onClick: () => actions.goToSessionItem?.(nav.index),
      }, formatFaNumber(nav.number))
    )
  );
  scheduleStudyStripAutoScroll(stripEl);

  return el('div', { className: 'stack', style: { gap: '8px' } },
    el('div', { className: 'row-between' },
      el('div', { className: 'row' },
        el('span', { className: 'badge badge-primary' },
          `${progressPrefix} ${formatFaNumber(idx + 1)} از ${formatFaNumber(session.totalItems)}`
        ),
        entitlement && entitlement.isFullAccess === false && quota.limit != null
          ? el('span', { className: `badge ${quota.remaining > 0 ? 'badge-warning' : 'badge-danger'}` },
              `باقیمانده امروز: ${formatFaNumber(quota.remaining)} از ${formatFaNumber(quota.limit)}`
            )
          : null,
        el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          title: 'مشاهده جزئیات واژه',
          onClick: () => actions.openWordDetailModal(concept),
        }, svgIcon('info', 16), 'جزئیات')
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
    ),
    stripEl
  );
}

export function renderFlashcardBody(ctx, header, session, item, concept) {
  const { state, actions } = ctx;
  const idx = session.currentPosition;
  const recordedAnswer = session.answerRecords?.[idx] || null;
  const { prompt, promptDir, answerList, spanishText } = getPromptAndAnswer(concept, session.direction);
  const revealed = Boolean(state.studyCardRevealed);
  const ls = state.learningMap.get(`${concept.id}:${session.direction}`) || null;
  const ds = state.difficultyMap.get(`${concept.id}:${session.direction}`) || null;
  const algo = resolveEffectiveAlgorithm(session, state.settings);
  const previews = getCardIntervalPreviews(ls, algo, Number(state.settings.desiredRetention || 0.90));
  const categoryName = state.settings.showCategoryInReview
    ? resolveCategoryName(state.categories, concept)
    : null;

  // Auto-play TTS when enabled in settings
  if (state.settings.ttsEnabled !== false && state.settings.ttsAutoPlay && spanishText) {
    const autoKey = `${item.id}:${session.direction === 'NORMAL' ? 'prompt' : (revealed ? 'answer' : 'wait')}`;
    if (autoKey !== `${item.id}:wait` && state.lastAutoPlayedKey !== autoKey) {
      state.lastAutoPlayedKey = autoKey;
      setTimeout(() => speakSpanish(spanishText, state.settings), 80);
    }
  }

  const isFocused = Boolean(state.focusMap?.has(concept.id));
  const relations = state.relationsByConcept?.get(concept.id) || [];
  const groups = state.learningGroupsByConcept?.get(concept.id) || [];

  const cardNode = el('div', {
    className: 'flashcard gemini-card',
    dataset: { studyId: concept.id + ':' + session.currentPosition + ':' + revealed },
    role: 'button',
    tabindex: '0',
    onClick: () => {
      state.studyCardRevealed = recordedAnswer ? !state.studyCardRevealed : true;
      actions.rerender();
    },
  },
    el('div', { className: 'row-between', style: { width: '100%' } },
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        el('span', { className: 'badge' }, concept.entryType || 'WORD'),
        el('span', { className: 'badge badge-warning' }, DIFFICULTY_LABELS[ds?.currentDifficulty || concept.defaultDifficulty || 'EASY']),
        categoryName ? el('span', { className: 'badge badge-primary' }, svgIcon('folder', 14), categoryName) : null,
        concept.scope === 'personal' ? el('span', { className: 'badge badge-primary' }, 'شخصی') : null
      ),
      el('div', { className: 'row', style: { gap: '6px' } },
        el('button', {
          type: 'button',
          className: `star-icon-btn ${isFocused ? 'active' : ''}`,
          title: isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
          'aria-label': isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
          onClick: (e) => {
            e.stopPropagation();
            actions.toggleFocusConcept(concept.id);
          },
        }, svgIcon(isFocused ? 'star' : 'starOutline', 20)),
        spanishText && state.settings.ttsEnabled !== false ? el('button', {
          type: 'button',
          className: 'speak-icon-btn',
          title: 'تلفظ اسپانیایی',
          'aria-label': 'تلفظ اسپانیایی',
          onClick: (e) => { e.stopPropagation(); speakSpanish(spanishText, state.settings); },
        }, svgIcon('volume', 22)) : null
      )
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
          ),
          ...relatedPanels(ctx, item, concept, relations, groups)
        )
      : el('p', { className: 'muted', style: { margin: '12px 0 0', fontSize: '0.88rem' } },
          'برای مشاهده پاسخ روی کارت ضربه بزنید یا کلید Space را بفشارید'
        )
  );

  const allSessionAnswered = session.items.every((it, i) => it?.state === 'ANSWERED' || Boolean(session.answerRecords?.[i]));

  let controls;
  if (recordedAnswer != null) {
    const recordedLabel = RATING_LABELS_FA[recordedAnswer.rating] || (recordedAnswer.isCorrect ? 'بلد بودم' : 'نمی‌دانستم');
    controls = el('div', { className: 'stack', style: { gap: '8px' } },
      el('div', { className: `study-recorded-banner ${recordedAnswer.isCorrect ? 'correct' : 'wrong'}` },
        el('span', {}, `پاسخ ثبت‌شده: ${recordedLabel}`)
      ),
      el('div', { className: 'study-nav-actions' },
        idx > 0
          ? el('button', {
              type: 'button',
              className: 'btn btn-secondary',
              onClick: () => actions.previousSessionItem?.(),
            }, 'قبلی')
          : null,
        el('button', {
          type: 'button',
          className: 'btn btn-secondary',
          onClick: () => { state.studyCardRevealed = !state.studyCardRevealed; actions.rerender(); },
        }, revealed ? 'روی کارت' : 'پشت کارت'),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          style: { flex: 1 },
          onClick: () => actions.nextSessionItem?.(),
        }, allSessionAnswered ? 'مشاهده نتیجه مرور' : 'کارت بعدی')
      )
    );
  } else if (!revealed) {
    controls = el('div', { className: 'study-nav-actions' },
      idx > 0
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => actions.previousSessionItem?.(),
          }, 'قبلی')
        : null,
      el('button', {
        type: 'button',
        className: 'review-start-cta',
        style: { flex: 1 },
        onClick: () => { state.studyCardRevealed = true; actions.rerender(); },
      }, 'نمایش پاسخ')
    );
  } else if (algo === 'YADIN' || algo === 'LEITNER') {
    controls = el('div', { className: 'stack', style: { gap: '8px' } },
      el('div', { className: 'rating-grid-2' },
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
      ),
      idx > 0
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => actions.previousSessionItem?.(),
          }, 'کارت قبلی')
        : null
    );
  } else {
    controls = el('div', { className: 'stack', style: { gap: '8px' } },
      el('div', { className: 'rating-grid-4' },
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
      ),
      idx > 0
        ? el('button', {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => actions.previousSessionItem?.(),
          }, 'کارت قبلی')
        : null
    );
  }

  return el('div', { className: 'study-wrap' }, header, cardNode, controls);
}

export function renderQuizBody(ctx, header, session, item, concept) {
  const { state, actions } = ctx;
  const idx = session.currentPosition;
  const recordedAnswer = session.answerRecords?.[idx] || null;

  if (!state.currentQuizQuestion || state.currentQuizQuestion.itemId !== item.id) {
    if (recordedAnswer?.quizQuestion) {
      state.currentQuizQuestion = { ...recordedAnswer.quizQuestion };
    } else {
      const qBuilt = item.quizQuestion
        || buildQuizQuestion(
          concept,
          state.allConcepts,
          session.direction,
          session.quizLevel || 'BEGINNER',
          session.usedDistractorCounts,
          {
            v5CutoverMode: actions.getEffectiveV5CutoverMode?.() || state.settings?.v5BilingualReviewMode || 'bilingual',
            bilingualCatalog: state.bilingualCatalog || null,
            promptId: concept.id,
            currentUserId: state.user?.id ?? null,
          }
        );
      if (!qBuilt) {
        session.mode = 'FLASHCARD';
        session.quizLevel = null;
        state.currentQuizQuestion = null;
        return renderFlashcardBody(ctx, header, session, item, concept);
      }
      item.quizQuestion = qBuilt;
      if (qBuilt.shadowComparison) {
        actions.recordShadowComparison?.(item.id, qBuilt.shadowComparison);
      }
      state.currentQuizQuestion = {
        ...qBuilt,
        itemId: item.id,
        selectedIndex: recordedAnswer ? recordedAnswer.selectedIndex : null,
      };
    }
  }
  const q = state.currentQuizQuestion;
  const answered = q.selectedIndex !== null;
  const categoryName = state.settings.showCategoryInReview
    ? resolveCategoryName(state.categories, concept)
    : null;

  // Auto-play TTS in quiz when prompt is Spanish (NORMAL) or when answered in REVERSE
  if (state.settings.ttsEnabled !== false && state.settings.ttsAutoPlay && q.spanishText) {
    const autoKey = `quiz:${item.id}:${session.direction === 'NORMAL' ? 'prompt' : (answered ? 'answer' : 'wait')}`;
    if (autoKey !== `quiz:${item.id}:wait` && state.lastAutoPlayedKey !== autoKey) {
      state.lastAutoPlayedKey = autoKey;
      setTimeout(() => speakSpanish(q.spanishText, state.settings), 80);
    }
  }

  const isFocused = Boolean(state.focusMap?.has(concept.id));

  const promptCard = el('div', { className: 'gemini-card', style: { textAlign: 'center', padding: '24px 20px' } },
    el('div', { className: 'row-between' },
      el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        el('span', { className: 'badge badge-primary' }, `سطح: ${session.quizLevel || 'BEGINNER'}`),
        categoryName ? el('span', { className: 'badge' }, svgIcon('folder', 14), categoryName) : null
      ),
      el('div', { className: 'row', style: { gap: '6px' } },
        el('button', {
          type: 'button',
          className: `star-icon-btn ${isFocused ? 'active' : ''}`,
          title: isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
          'aria-label': isFocused ? 'حذف از مخزن کلمات مهم' : 'افزودن به مخزن کلمات مهم',
          onClick: () => actions.toggleFocusConcept(concept.id),
        }, svgIcon(isFocused ? 'star' : 'starOutline', 20)),
        q.spanishText && state.settings.ttsEnabled !== false ? el('button', {
          type: 'button',
          className: 'speak-icon-btn',
          'aria-label': 'تلفظ اسپانیایی',
          onClick: () => speakSpanish(q.spanishText, state.settings),
        }, svgIcon('volume', 22)) : null
      )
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

  const autoAdvSec = Number(state.settings.quizAutoAdvanceSeconds ?? 5);
  const fullAnswerDisplay = String(q.combinedAnswerDisplay || q.answer || '').trim();
  const hasMultipleMeanings = Array.isArray(q.validAnswerTexts) && q.validAnswerTexts.length > 1;
  const answerDirAttr = q.answerDir === 'ltr' ? 'ltr' : 'rtl';
  const allQuizAnswered = session.items.every((it, i) => it?.state === 'ANSWERED' || Boolean(session.answerRecords?.[i]));
  const nextLabel = allQuizAnswered || idx + 1 >= session.items.length ? 'مشاهده نتیجه' : 'سؤال بعدی';

  const feedbackBanner = answered
    ? el('div', { className: 'gemini-card stack', style: { gap: '6px' } },
        el('strong', { style: { color: q.selectedIndex === q.correctIndex ? 'var(--success)' : 'var(--danger)' } },
          q.selectedIndex === q.correctIndex
            ? 'پاسخ صحیح!'
            : el('span', {}, 'پاسخ درست: ', el('bdi', { dir: answerDirAttr, className: q.answerDir === 'ltr' ? 'es-text' : 'fa-text' }, fullAnswerDisplay))
        ),
        q.selectedIndex === q.correctIndex && hasMultipleMeanings
          ? el('div', { className: 'muted', style: { fontSize: '0.8rem' } },
              'همه معانی معتبر: ',
              el('bdi', { dir: answerDirAttr, className: q.answerDir === 'ltr' ? 'es-text' : 'fa-text' }, fullAnswerDisplay)
            )
          : null,
        autoAdvSec > 0 && !session.quotaExhaustedMidSession
          ? el('div', { className: 'muted', style: { fontSize: '0.78rem' } },
              `انتقال خودکار پس از ${formatFaNumber(autoAdvSec)} ثانیه...`
            )
          : null
      )
    : null;

  const navBar = el('div', { className: 'study-nav-actions' },
    el('button', {
      type: 'button',
      className: 'btn btn-secondary',
      disabled: idx === 0,
      onClick: () => actions.previousSessionItem?.(),
    }, 'قبلی'),
    el('button', {
      type: 'button',
      className: 'btn btn-primary',
      style: { flex: 1 },
      disabled: !answered,
      onClick: () => actions.advanceQuizNext(),
    }, answered ? nextLabel : 'یک گزینه را انتخاب کنید')
  );

  return el('div', { className: 'study-wrap' }, header, promptCard, optionsNode, feedbackBanner, navBar);
}

export function renderSessionSummaryView(ctx) {
  const { state, actions } = ctx;
  const summary = state.lastSessionSummary;
  if (!summary) {
    return el('div', { className: 'gemini-card empty-state' }, 'جلسه‌ای برای نمایش وجود ندارد.');
  }

  const acc = summary.total > 0 ? Math.round((summary.correct / summary.total) * 100) : 0;

  return el('div', { className: 'study-wrap' },
    el('div', { className: 'card card-hero', style: { textAlign: 'center', padding: '32px 22px', borderRadius: '24px' } },
      el('h2', { style: { margin: '0 0 8px' } }, 'جلسه مرور با موفقیت به پایان رسید'),
      el('div', { style: { fontSize: '2.6rem', fontWeight: 900, margin: '8px 0' } }, `${formatFaNumber(acc)}٪`),
      el('p', { className: 'muted', style: { margin: 0 } },
        `${formatFaNumber(summary.correct)} پاسخ صحیح از ${formatFaNumber(summary.total)} واژه`
      )
    ),

    summary.endedEarlyReason === 'DAILY_QUOTA_REACHED'
      ? el('div', { className: 'alert-warning', style: { fontSize: '0.86rem' } },
          `ظرفیت ${formatFaNumber(summary.dailyCap ?? 0)} پاسخ روزانه شما در حالت پایه پر شد و ادامه جلسه برای حفظ سهمیه و موعد کارت‌های باقی‌مانده متوقف گردید.`
        )
      : null,

    summary.newlyUnlocked && summary.newlyUnlocked.length > 0
      ? el('div', { className: 'gemini-card stack' },
          sectionHeader('دستاوردهای جدید بازشده', 'trophy', 'tone-amber'),
          ...summary.newlyUnlocked.map((ach) =>
            el('div', { className: 'row-between' },
              el('strong', {}, ach.titleFa),
              el('span', { className: 'status-pill tone-amber' }, ach.tier)
            )
          )
        )
      : null,

    el('div', { className: 'row' },
      el('button', {
        type: 'button',
        className: 'review-start-cta',
        style: { flex: 1 },
        onClick: () => actions.startSession(),
      }, svgIcon('play', 20), 'شروع جلسه جدید'),
      el('button', {
        type: 'button',
        className: 'btn btn-secondary',
        style: { minHeight: '54px', borderRadius: '999px', padding: '0 22px' },
        onClick: () => actions.navigate('home'),
      }, 'بازگشت به خانه')
    )
  );
}

const expansion = new WeakMap();
function relatedPanels({state, actions}, item, concept, relations, groups) {
  const sections = studySections(concept.id, relations, groups, extractConceptTexts, RELATION_TYPE_LABELS);
  const small = sections.reduce((n, s) => n + s.items.length, 0) <= 3;
  if (!expansion.has(item)) expansion.set(item, new Map());
  const saved = expansion.get(item);
  return sections.map(({title, rank, items}) => {
    const current = saved.get(rank) || { open: small || rank < 3, all: false };
    saved.set(rank, current);
    const list = el('div', {});
    const heading = el('button', { type:'button', className:'related-heading', onClick: () => {
      current.open = !current.open;
      refresh();
    }});
    function refresh() {
      heading.textContent = title + ' (' + formatFaNumber(items.length) + ') ' + (current.open ? '−' : '+');
      heading.setAttribute('aria-expanded', String(current.open));
      list.replaceChildren();
      if (!current.open) return;
      for (const row of current.all ? items : items.slice(0, 3)) {
        const focused = state.focusMap?.has(row.id);
        list.appendChild(el('div', {className:'related-entry'},
          el('button', {type:'button', className:'related-word', disabled:!row.concept,
            onClick: () => actions.openWordDetailModal(row.concept)},
            el('bdi', {dir:'ltr', className:'es-text'}, row.es), row.fa ? ' — ' + row.fa : '',
            row.tags.size > 1 || row.grouped ? el('small', {className:'muted'}, [...row.tags].join(' · ')) : null,
            ...[...row.notes].map(note => el('small', {dir:'auto'}, note))),
          el('button', {type:'button', className:'btn btn-secondary btn-sm', 'aria-label':'تلفظ ' + row.es,
            onClick: () => speakSpanish(row.es, state.settings)}, svgIcon('volume', 16)),
          row.concept ? el('button', {type:'button', className:'btn btn-secondary btn-sm',
            'aria-label':'ستاره برای ' + row.es, 'aria-pressed':String(!!focused),
            onClick: () => actions.toggleFocusConcept(row.id)}, svgIcon(focused ? 'star' : 'starOutline', 16)) : null));
      }
      if (items.length > 3) list.appendChild(el('button', {type:'button', className:'chip',
        onClick: () => { current.all = !current.all; refresh(); }},
        current.all ? 'نمایش کمتر' : 'نمایش ' + formatFaNumber(items.length - 3) + ' مورد دیگر'));
    }
    refresh();
    return el('div', {className:'study-relations-box related-panel', onClick:e => e.stopPropagation()}, heading, list);
  });
}
