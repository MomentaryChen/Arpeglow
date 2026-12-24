import { Link } from '../../router';
import type { SiteConfig } from '../../types';
import { GitHubIcon } from '../GitHubIcon';
import { Icon } from '../Icon';
import { Contact, Page } from './shared';

/** 關於本站（英文）。譯自 About.zh-TW.tsx，以中文版為準 */
export default function About({ config }: { config: SiteConfig }) {
  return (
    <Page title={`About ${config.siteName}`} config={config} translated>
      <p>
        {config.siteName} takes you from finding a song to playing it. On piano, you can practise from the staff or falling notes, find MIDI files, and turn audio
        files into MIDI. On guitar and ukulele, you can tune with the tuner, strum along with chord sheets and chord diagrams, play the rhythm game in “TAB
        fingerstyle”, and turn audio files into sheets to practise. Each instrument has its own practice page and practice history. One part of the site, “yt2MIDI
        song search”, is a <strong>search and link tool</strong>: enter a song title and it uses YouTube API Services to search YouTube for MIDI and piano tutorial
        videos, then picks out the links their creators put in the video descriptions, so that you can find the original source. If there is no MIDI to be found,
        Audio to MIDI lets you make one yourself in your browser, then listen to it and play along.
      </p>
      <p>
        To see what the site can do and how to use it, read <Link to="/intro">Features</Link>.
      </p>
      <h2>Why I made this site</h2>
      <p>
        When I wanted to learn a piece, I would often come across a wonderful Synthesia piano video on YouTube whose creator had generously put the MIDI in the
        description. But those links are scattered across the descriptions of one video after another. You have to open each video and scroll down to find them, and
        even then you do not know which ones really download or whether you may use them freely.
      </p>
      <p>
        So I made yt2MIDI, to make finding MIDI simple while leaving the credit and the traffic with the original creators. This site only helps you find the link; the
        file is always downloaded from the source the creator provides. I hope it gets more people playing the songs they love. Audio to MIDI and piano practice came
        later, and the site was renamed {config.siteName}, with yt2MIDI kept as the name of the song search. After that came support for guitar and ukulele: a tuner,
        chord practice where you strum along with a chord sheet, and a rhythm game for TAB fingerstyle.
      </p>
      <h2 id="contact">Contact me</h2>
      <p>If you have a suggestion, want to work together, have found a bug or just want to say hello, please get in touch:</p>
      <ul className="contact-list">
        <li>
          <Icon name="mail" size={18} /> Email: <Contact config={config} />
        </li>
        {config.contactGithub && (
          <li>
            <GitHubIcon size={18} /> GitHub:{' '}
            <a href={config.contactGithub} target="_blank" rel="noreferrer">
              {config.contactGithub.replace(/^https:\/\/(www\.)?/, '')}
            </a>
          </li>
        )}
      </ul>
      <h2>What this site does not do</h2>
      <ul>
        <li>
          This site <strong>does not host or redistribute</strong> any MIDI or music files for people to download: files in the search results are always downloaded
          from the source the creator provides. If you choose to sign in, your own songs, chord sheets and so on sync to your account. That is a private space that
          only you can see; it is not public and is not shared with anyone else (see the <Link to="/privacy">privacy policy</Link>).
        </li>
        <li>
          Links come from public third-party information in video descriptions. This site <strong>does not guarantee</strong> their licensing status, accuracy or
          safety.
        </li>
        <li>Videos are played directly by the YouTube player. The rights to the videos and their descriptions belong to their respective creators.</li>
      </ul>
      <h2>Safety check before you follow a link</h2>
      <ul>
        <li>When you click a link from a video description, this site first shows a “You are leaving this site” dialog with the real destination domain.</li>
        <li>
          Short URLs (such as bit.ly and tinyurl) are first expanded by this site’s server, so that you can see the real destination before you go. When you confirm,
          you go straight to the expanded address.
        </li>
        <li>
          You are warned when: the address uses an IP address directly, the domain contains internationalised characters (xn--), the address contains something in the
          form of a username and password, it points to an executable file (.exe, .apk and so on), it uses a non-standard port, the connection is not encrypted, or
          the link has been blocked by this site.
        </li>
        <li>
          <strong>This is only a basic check.</strong> It cannot recognise malicious files placed on ordinary sites (such as cloud drives), and it does not mean that
          the linked content is safe or lawful.
        </li>
      </ul>
      <h2>Where the labels and the order come from</h2>
      <ul>
        <li>“MIDI link” and “Download link”: decided automatically from the link address and the description text.</li>
        <li>
          “Creator states: public domain / CC licence / free to use”: added automatically when related words appear in the video description. It{' '}
          <strong>only represents the creator’s own statement</strong>, which this site cannot confirm.
        </li>
        <li>
          “Marked CC BY on YouTube”: the licence setting of the video on YouTube. It is the licence of the video itself and does not necessarily cover the MIDI file in
          the description.
        </li>
        <li>
          “Link to a free-licence site”: the MIDI link in the description points to a site that states a free-licence or public-domain policy (currently the Mutopia
          Project and IMSLP). The actual licence is still the one shown on the page of each work on that site.
        </li>
        <li>Default order: videos with clear licensing information first, then those with a MIDI link, then by likes and views.</li>
      </ul>
      <h2>Found a problem?</h2>
      <p>
        There is a “Report” button next to every video and every link. Rights holders can also write to <Contact config={config} />. For how reports are handled, see
        “Reports and takedown” in the <Link to="/terms">terms of service</Link>.
      </p>
      <h2>Source available</h2>
      <p>
        The code of {config.siteName} is public on GitHub. Since v3.0.0 it is licensed under FSL-1.1-ALv2 (source available; a version may also be used under
        Apache-2.0 once two years have passed since its release). You are welcome to read it, host it yourself or contribute. For the main points of the licence, the
        architecture and the third-party components used, see <Link to="/intro#open-source">“Source available” on the Features page</Link>.
      </p>
      <h2>Version</h2>
      <p>
        Current version: <code>v{__APP_VERSION__}</code>
      </p>
    </Page>
  );
}
