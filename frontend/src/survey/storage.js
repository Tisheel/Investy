/**
 * Survey answers and the last plan live in sessionStorage: they survive a refresh
 * but are gone when the tab closes. Nothing is stored on a server.
 */
const ANSWERS = 'investy.survey.v1';
const PLAN = 'investy.plan.v1';

const read = (k) => {
  try {
    const v = sessionStorage.getItem(k);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    sessionStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or disabled: the app still works, it just won't survive a refresh */
  }
};

export const loadAnswers = () => read(ANSWERS);
export const saveAnswers = (a) => write(ANSWERS, a);
export const loadPlan = () => read(PLAN);
export const savePlan = (p) => write(PLAN, p);
export const hasSavedPlan = () => !!read(PLAN);
export function clearAll() {
  try {
    sessionStorage.removeItem(ANSWERS);
    sessionStorage.removeItem(PLAN);
  } catch {
    /* ignore */
  }
}
