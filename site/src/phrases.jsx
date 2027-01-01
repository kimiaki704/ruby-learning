// 短い名前を狭い所で折り返すときに、言葉の途中で切れないようにする。切ってよい所に <wbr> を置く
const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });

export default function Phrases({ text }) {
  // カタカナの言葉は、8 文字までは切らない
  const words = [...text.matchAll(/\p{scx=Kana}+/gu)].filter(([word]) => word.length <= 8);
  const insideWord = (i) => words.some(({ 0: word, index }) => index < i && i < index + word.length);

  const phrases = [''];
  for (const { segment, index } of segmenter.segment(text)) {
    const last = phrases.at(-1);
    const follows =
      /^[\p{scx=Hira}\p{P}\s]+$/u.test(segment) || // 「と」「の」や記号
      (/\p{scx=Han}$/u.test(last) && /^\p{scx=Han}\p{scx=Hira}*$/u.test(segment)); // 「全体」のあとの「像」
    if (follows || insideWord(index)) phrases[phrases.length - 1] += segment;
    else phrases.push(segment);
  }
  return phrases.filter(Boolean).flatMap((phrase, i) => (i ? [<wbr key={i} />, phrase] : [phrase]));
}
