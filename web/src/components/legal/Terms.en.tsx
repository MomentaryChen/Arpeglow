import { Link } from '../../router';
import type { SiteConfig } from '../../types';
import { Contact, Missing, Operator, Page, YT_TERMS } from './shared';

/** 服務條款（英文）。譯自 Terms.zh-TW.tsx，以中文版為準；編號要跟中文版一樣 */
export default function Terms({ config }: { config: SiteConfig }) {
  return (
    <Page title="Terms of service" config={config} translated>
      <p className="draft">These terms are a draft and should be reviewed by a legal professional before the official launch.</p>
      <h2>1. Agreement to these terms</h2>
      <p>
        {config.siteName} (“this site”, operated by <Operator config={config} />) uses YouTube API Services.{' '}
        <strong>By using this site, you agree to be bound by the </strong>
        <a href={YT_TERMS} target="_blank" rel="noreferrer">
          YouTube Terms of Service
        </a>
        , and you agree to these terms and to this site’s <Link to="/privacy">privacy policy</Link>.
      </p>
      <h2>2. Nature of the service</h2>
      <ul>
        <li>
          <strong>Search and links</strong>: this site shows YouTube search results, embeds the YouTube player and lists the links to original sources found in video
          descriptions, to help you find MIDI for piano, and chord sheets and TAB for guitar and ukulele. This site does not host or redistribute these MIDI files,
          music files, chord sheets or TAB for people to download (for content you sync to your own account after signing in, see section 5).
        </li>
        <li>
          <strong>Practice tools</strong>: MIDI listening and play-along practice, “Audio to MIDI” (see section 4), playing along with and listening to chord sheets,
          the tuner, and TAB practice for guitar and ukulele. These tools run in your browser. For how data such as play-along scores is handled, see the{' '}
          <Link to="/privacy">privacy policy</Link>.
        </li>
        <li>
          <strong>Chord sheets</strong>: chord sheets you paste, write yourself or import are stored only on your device; they sync to your account only when you are
          signed in (section 5). When you import chords from a video description, this site’s server fetches the chords in the description on the spot, only when you
          ask for them, and passes them to you; it neither stores nor logs this text. This site does not guarantee the licensing status of chord sheets. Before using,
          adapting or sharing any chord sheet, you should confirm the licence with the original author or the rights holder yourself.
        </li>
        <li>
          <strong>Microphone</strong>: it is turned on only when you use a feature that needs it and after you allow it when the browser asks: the tuner; the microphone
          you turn on when playing along; rhythm mode for guitar and ukulele (turned on when you press start practising and turned off when practice ends); “Get ready”
          in chord play-along and “TAB fingerstyle”; and “Listen to me” in chord play-along. The sound used by these features is analysed live in your browser only. It
          is not recorded to a file and not uploaded to the server; see the <Link to="/privacy">privacy policy</Link>. For the case where the microphone is used to
          record the sound of a YouTube video, see section 4.
        </li>
      </ul>
      <h2>3. Third-party links and licensing</h2>
      <ul>
        <li>
          Links come from public third-party information. This site does not store the files and does not guarantee their licensing status, accuracy, availability or
          safety.
        </li>
        <li>Licence-related labels are automatically detected statements by the creators. They are not a guarantee by this site or legal advice.</li>
        <li>
          Labels such as “Free” and “Paid”, and the type of a sheet, such as chord sheet or TAB, are all results of automatic detection. They may be wrong, and this
          site does not guarantee that they are correct.
        </li>
        <li>
          The safety check before you follow a link can only reduce the risk. It does not guarantee that the destination site or its files are safe, and a result of
          “Nothing unusual found” does not mean that the content is safe.
        </li>
        <li>
          Before downloading, using, adapting or distributing any file, you should confirm the licence with the original author or the rights holder yourself.
        </li>
      </ul>
      <h2>4. Audio to MIDI</h2>
      <ul>
        <li>
          “Audio to MIDI” converts only audio files you choose yourself, or the sound of a video that you record yourself (see the next item). The conversion is done in
          your browser, and the audio file is not uploaded to this site’s server. The resulting MIDI is not uploaded either; only when you save it to “My songs” and are
          signed in does it sync privately to your account (section 5). This site does not publish or distribute them.
        </li>
        <li>
          <strong>Recording the sound of a YouTube video</strong>: you can open the transcription page for a video from the search results (or, in guitar or ukulele
          mode, by pasting the video’s address) and choose to record, in your browser, the sound of that video as it plays and turn it into MIDI. Chrome and Edge on a
          computer record the sound of the tab directly: recording starts only after you press the record button and choose, in the browser’s screen-sharing window, to
          share this tab and its audio. Other browsers (such as Firefox, Safari and those on phones) cannot record the sound of a tab, so the microphone is used
          instead to record the video’s sound as it comes out of the speakers: this site first shows a notice, and recording starts only after you confirm and allow
          the microphone. The microphone may also pick up sounds around you (such as talking). The video is played as usual by the embedded YouTube player. The recorded
          sound is held only temporarily in the browser’s memory for the transcription; the microphone is turned off as soon as recording ends, and the sound is not
          saved to a file or uploaded to this site’s server. This site’s server does not download any video or audio from YouTube. All that remains is the resulting
          notes and MIDI, and only when you download them or save them to “My songs” (if you are signed in, they sync privately to your account, section 5). This site
          does not create or provide shared transcription data for videos. This feature is for your personal practice only: you should confirm yourself that you have
          the right to use the content of the video in this way, and you must still comply with the YouTube Terms of Service when you use YouTube.
        </li>
        <li>
          <strong>AI correction (optional)</strong>: you can use an AI service of your own to check a transcription, or to check the chords of a chord sheet. The note
          data of the transcription or the chord data (without lyrics) is sent to the AI service you chose only when you press “Start correction”, or when you paste
          the prompt into an AI yourself. Your use of that service is subject to its terms, and you bear the cost. AI can be wrong, and this site does not guarantee
          that its corrections are right.
        </li>
        <li>
          You warrant that you have the right to use the audio you choose or record, for example your own performance or work, a recording you have permission to use, or
          content in the public domain.
        </li>
        <li>
          The resulting MIDI reproduces the melody and harmony of the original piece. If the original piece is protected by copyright, the resulting MIDI may constitute
          a reproduction or an adaptation of it, and should be used only to the extent permitted by law (for example, personal, non-commercial practice). Before
          sharing it publicly, uploading it, selling it or making any other commercial use of it, you should obtain the rights holder’s permission yourself.
        </li>
        <li>You are responsible for how you use the results.</li>
      </ul>
      <h2>5. Sign-in and cloud sync (optional)</h2>
      <ul>
        <li>
          Signing in is optional. You can use all of this site’s practice and search features without signing in. Signing in only lets you sync between devices, and
          keep your data after clearing your browser data.
        </li>
        <li>
          <strong>Private space</strong>: content synced to an account (such as chord sheets, My songs, TAB files and practice history) can be read only by you, signed
          in to that same account. This site provides no sharing links, does not make the content public, does not let search engines index it, and does not share
          content between accounts.
        </li>
        <li>
          <strong>Your warranty</strong>: you warrant that you have the right to keep the content you sync, for example sheets you wrote, your own performances, files
          you have permission to use, or files kept for personal practice to the extent permitted by law. You are responsible for the content you sync.
        </li>
        <li>
          Each account has a storage limit. Once it is exceeded, no more content can be added to sync. This site may adjust the limit in order to keep the service
          running.
        </li>
        <li>
          This site does its best to preserve synced data, but does not guarantee that data will never be lost. Please keep your own copy of important data with
          “Export” on the account page.
        </li>
        <li>
          You can delete your account at any time on the account page. The account and its synced data are deleted immediately and cannot be recovered (see the{' '}
          <Link to="/privacy">privacy policy</Link>).
        </li>
      </ul>
      <h2>6. Rules of use</h2>
      <ul>
        <li>You must not make large numbers of queries with automated programs, interfere with the operation of this site, or circumvent its rate limits.</li>
        <li>
          To keep the service running and stay within the YouTube API quota, this site limits the number of new searches per day, both for each user and for the whole
          site.
        </li>
        <li>You must not abuse the report feature.</li>
      </ul>
      <h2>7. Reports and takedown</h2>
      <ol>
        <li>
          Use the “Report” button next to a video or link, or write to <Contact config={config} />. Rights holders, please provide: the title of the work, a
          statement of your rights, the address of the video or link to be removed, and your contact details.
        </li>
        <li>
          This site will review the notice within {config.takedownResponseDays} working {config.takedownResponseDays === 1 ? 'day' : 'days'} of receiving it.
        </li>
        <li>
          Once confirmed, the video, link, channel or domain concerned is added to the blocklist and removed from the search results and recommended videos (including
          the featured ones). This takes effect immediately, apart from browser caching of up to 1 minute.
        </li>
        <li>A report never removes content automatically. Every report is reviewed by a person, to prevent abuse.</li>
        <li>
          The videos themselves are hosted by YouTube. To have a video removed from YouTube, please submit a separate copyright complaint to YouTube.
        </li>
        <li>
          <strong>Content synced by users</strong>: a rights holder who believes that content a user has synced to an account infringes their rights should also give
          notice through the channels above. After receiving a valid notice, this site will remove the content or disable access to it, and will tell the user which
          item it was and why through an on-site notification on the account page (this site does not have users’ email addresses). A removed item cannot be synced to
          the account again. When handling a notice, administrators can use only the account ID to look up the titles, sizes and dates of the items in that account;
          they do not view the content.
        </li>
        <li>
          <strong>Repeat infringement</strong>: if a user is confirmed to have infringed repeatedly, this site will terminate their account and delete the content in it.
          They will not be able to sign in again with the same sign-in identity.
        </li>
        <li>
          The notice and takedown procedure above is designed in accordance with the provisions on limitation of liability for internet service providers in Chapter
          VI-1 of the Copyright Act of the Republic of China (Taiwan). These terms do not constitute legal advice.
        </li>
      </ol>
      <h2>8. Disclaimer</h2>
      <p>
        This site provides the service “as is” and does not guarantee that it will be uninterrupted or free of errors. To the extent permitted by law, this site is not
        liable for any damage arising from the use of third-party links or files.
      </p>
      <h2>9. Governing law</h2>
      <p>{config.governingLaw ?? <Missing what="governingLaw" />}</p>
      <h2>10. Changes to these terms</h2>
      <p>This site may change these terms. If a change is material, you will be asked to agree again the next time you use the site.</p>
    </Page>
  );
}
