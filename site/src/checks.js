// 読み終えた章と、付けた印を、このブラウザの中に覚える。使えないブラウザでは、覚えないだけ
const KEY = 'backend-lab'; // 変えると、これまでに付けた印が消える

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
};

export const getChecks = () => load().checks ?? {};
export const getLast = () => load().last;

const save = (change) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...load(), ...change }));
  } catch {
    // 保存できなくても、読むのには困らない
  }
};

export const setLast = (last) => save({ last });
export const setCheck = (key, on) => {
  const checks = getChecks();
  if (on) checks[key] = 1;
  else delete checks[key];
  save({ checks });
};
