// 図を部ごとに並べたページ
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { FIGURES, PARTS } from './catalog.js';

// GitHub Pages で見ているなら GitHub の教科書へ、手元で開いているなら隣のファイルへ
const { hostname, pathname } = location;
const owner = hostname.endsWith('.github.io') ? hostname.slice(0, -'.github.io'.length) : null;
const docs = owner ? `https://github.com/${owner}/${pathname.split('/').at(1)}/blob/main/docs/` : '../';

const figuresOf = (part) => FIGURES.filter((figure) => figure.part === Number(part));

const Figure = ({ id, ch, chapter, name, doc, View }) => (
  <article id={id}>
    <header>
      <h3>{name}</h3>
      <a href={docs + doc}>
        第 {ch} 章　{chapter}
      </a>
    </header>
    <View />
  </article>
);

const Page = () => {
  // 図は読み込んだあとに描くので、#ch01-request のような行き先へは自分で動かす
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  return (
    <>
      <h1>動かせる図</h1>
      <p>
        教科書に出てくる仕組みを、ボタンとつまみで動かせる図にしました。押す前に、次に何が起きるかを予想してみてください。スマートフォンでは、横向きにすると字が読みやすくなります。
      </p>
      <p>
        <a href={`${docs}README.md`}>教科書を読む</a>
      </p>
      <nav className="index">
        {Object.entries(PARTS).map(([part, title]) => (
          <div key={part}>
            <b>
              {part}. {title}
            </b>
            <ul>
              {figuresOf(part).map(({ id, name }) => (
                <li key={id}>
                  <a href={`#${id}`}>{name}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      {Object.entries(PARTS).map(([part, title]) => (
        <section key={part}>
          <h2>
            第 {part} 部　{title}
          </h2>
          {figuresOf(part).map((figure) => (
            <Figure key={figure.id} {...figure} />
          ))}
        </section>
      ))}
    </>
  );
};

createRoot(document.getElementById('app')).render(<Page />);
