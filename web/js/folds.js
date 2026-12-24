// Remembers which folds are open while a panel is drawn again. A fold is a
// <details data-fold="name"> from fold() in render.js; a fresh drawing always starts closed.

const FOLDS = "details[data-fold]";

// The names of the open folds inside root.
export function openFolds(root) {
  return [...root.querySelectorAll(FOLDS)].filter((f) => f.open).map((f) => f.dataset.fold);
}

// Opens the folds with these names inside root; the rest stay as they are.
export function reopenFolds(root, names) {
  for (const f of root.querySelectorAll(FOLDS)) if (names.includes(f.dataset.fold)) f.open = true;
}
