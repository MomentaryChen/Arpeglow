import { Link } from '../../router';
import { GitHubIcon, REPO_URL } from '../GitHubIcon';
import { aiServiceNames, ext, ThirdPartyTable } from './shared';

/** 介紹頁三種樂器都有的段落（英文）。譯自 Common.zh-TW.tsx */

/** 原始碼公開：兩種模式共用（頁尾與關於本站都連到 /intro#open-source）。FSL 不是開源授權，不要寫 open source */
export function OpenSourceSection({ name }: { name: string }) {
  return (
    <section id="open-source" className="in-sheet">
      <h2>
        <GitHubIcon size={18} /> Source available
      </h2>
      <p>
        All the code of {name} is public on {ext(REPO_URL, 'GitHub')}: the front end, the back end, Audio to MIDI and the admin area. Since v3.0.0 it is licensed under
        the {ext(`${REPO_URL}/blob/main/LICENSE`, 'Functional Source License 1.1 (FSL-1.1-ALv2)')}: the source is available, but this is not an OSI-approved open source
        licence. You are welcome to read it, host your own copy, or help make it better.
      </p>

      <h3>The licence in short</h3>
      <p className="muted small">This is a plain-language summary. Your actual rights and obligations are those in the full text of the LICENSE.</p>
      <ul>
        <li>
          <strong>You may</strong> use, copy, modify and distribute it, including for internal use, for non-commercial education and research, and to host it for
          yourself.
        </li>
        <li>
          <strong>You may not</strong> put it to a competing use, that is, include it in a commercial product or service offered to others that replaces {name} or offers
          substantially the same functionality.
        </li>
        <li>
          <strong>After two years</strong>: once two years have passed since a version was released, you may also use that version under the Apache License 2.0, and the
          restriction on competing use no longer applies.
        </li>
        <li>
          <strong>You must</strong> include the LICENSE (or a link to it) when you distribute it, and keep the copyright notices. For the history of the licence, see{' '}
          {ext(`${REPO_URL}/blob/main/NOTICE`, 'NOTICE')}.
        </li>
        <li>
          <strong>Also included</strong>: for permitted purposes, a licence to the author’s patents. If you claim that this project infringes a patent, the licence ends.
        </li>
        <li>
          <strong>Not included</strong>: any warranty, or any right to use the project’s name or trademarks.
        </li>
        <li>
          <strong>Appreciated</strong>: if you use it in a product or website, say “Based on Arpeglow (formerly yt2MIDI)” with a link to {ext(REPO_URL, 'GitHub')}. This is a
          request, not a condition of the licence.
        </li>
        <li>
          Versions published before the move to FSL (up to v2.0.0) can still be used under Apache-2.0, and versions up to and including v1.1.0 can also still be used under
          MIT.
        </li>
        <li>
          The licence covers only the code. It does not cover the YouTube videos and MIDI files listed on the site, whose rights belong to their respective creators.
        </li>
      </ul>

      <h3>Architecture</h3>
      <ul>
        <li>Front end: React + TypeScript, built with Vite.</li>
        <li>Back end: Node.js + Fastify, with PostgreSQL for the search cache and usage statistics, and the YouTube Data API for searching videos.</li>
        <li>Audio to MIDI: the Spotify Basic Pitch model, run in the browser with TensorFlow.js.</li>
        <li>Deployment: a single Docker image (back end + static front-end files), with Docker Compose and PostgreSQL.</li>
      </ul>

      <h3>Host your own</h3>
      <p>You need Node.js 22, pnpm and a YouTube Data API key. The database can be started with Docker.</p>
      <pre className="os-code">
        <code>{`git clone ${REPO_URL}.git
cd Arpeglow
pnpm install
pnpm db:up   # local PostgreSQL (optional)
pnpm dev     # http://localhost:5173`}</code>
      </pre>
      <p>For production deployment, environment variables and setting up the admin area, see the {ext(`${REPO_URL}#readme`, 'README')}.</p>

      <h3>Contributing</h3>
      <ul>
        <li>
          Found a bug or have an idea? Open an issue on {ext(`${REPO_URL}/issues`, 'GitHub Issues')}. Steps to reproduce it or a screenshot help a lot.
        </li>
        <li>
          Want to change the code? Fork the repository, branch from <code>develop</code> and send a pull request back to <code>develop</code>. Please run{' '}
          <code>pnpm test</code> first.
        </li>
        <li>
          Please do <strong>not</strong> open a public issue for a security problem. Tell us privately with the contact details on the <Link to="/about">About page</Link>.
        </li>
      </ul>

      <h3>Credits and third-party components</h3>
      <ThirdPartyTable />
      <p className="muted small">For the full list of dependencies, see the package.json files in the source code. Each component is used under its own licence.</p>

      <p>
        Current version: <code>v{__APP_VERSION__}</code> · {ext(`${REPO_URL}/blob/main/CHANGELOG.md`, 'Changelog')} · {ext(`${REPO_URL}/releases`, 'Releases')}
      </p>
    </section>
  );
}

/** 選用的「AI 校正」：轉譜頁與和弦譜編輯頁共用同一套說明 */
export function AiNote({ what }: { what: string }) {
  return (
    <details>
      <summary>Can my own AI help with corrections?</summary>
      <p>
        Yes. “AI correction” is optional and lists {what}. Use your own API key ({aiServiceNames()}), or copy the prompt into the AI you normally use. Every suggestion comes
        with a reason; only the ones you tick are applied, and you can undo them. The AI cannot hear the original and does guess wrong, so play it through before you decide.
      </p>
    </details>
  );
}

export function AiPrivacy({ sends }: { sends: string }) {
  return (
    <li>
      <strong>AI correction is up to you:</strong> only when you press “Start correction” is anything sent from your browser directly to the AI service you chose: {sends}.
      Your API key is not sent to this site.
    </li>
  );
}
