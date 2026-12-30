/**
 * Keyboard shortcut binding for active Flashcard and Quiz study sessions.
 */

import { resolveEffectiveAlgorithm } from './reviewEngine.js';

export function bindStudyKeyboardShortcuts({ state, actions, modalRoot, onRender }) {
  window.addEventListener('keydown', (e) => {
    if (state.route !== 'study' || !state.activeSession || modalRoot.classList.contains('open')) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

    const session = state.activeSession;
    if (session.mode === 'FLASHCARD') {
      const isAlreadyAnswered = Boolean(session.answerRecords?.[session.currentPosition]);
      if (e.code === 'Space' && (!state.studyCardRevealed || isAlreadyAnswered)) {
        e.preventDefault();
        state.studyCardRevealed = !state.studyCardRevealed;
        onRender();
      } else if (state.studyCardRevealed && !isAlreadyAnswered) {
        const algo = resolveEffectiveAlgorithm(session, state.settings);
        if (e.key === '1') actions.submitStudyAnswer('AGAIN');
        else if (e.key === '2') actions.submitStudyAnswer(algo === 'YADIN' ? 'GOOD' : 'HARD');
        else if (e.key === '3' && algo !== 'YADIN') actions.submitStudyAnswer('GOOD');
        else if (e.key === '4' && algo !== 'YADIN') actions.submitStudyAnswer('EASY');
      }
    } else if (session.mode === 'QUIZ' && state.currentQuizQuestion) {
      const q = state.currentQuizQuestion;
      if (q.selectedIndex === null && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < q.options.length) actions.selectQuizOption(idx);
      } else if (q.selectedIndex !== null && (e.key === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        actions.advanceQuizNext();
      }
    }
  });
}
