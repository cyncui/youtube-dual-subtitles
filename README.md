# English + Japanese subtitles for YouTube

I wanted to keep my eyes on the Japanese and glance at the English when I got stuck. The Japanese goes on top. The English underneath is smaller and a little dimmer. Hover over **図書館** and **としょかん** appears above it.

![The Japanese subtitle appears above the smaller English subtitle. The EN/JA button is active.](docs/dual-captions.png)

## Install

1. [Download the ZIP](https://github.com/cyncui/youtube-dual-subtitles/releases/latest/download/youtube-dual-subtitles.zip) and unzip it.
2. In Chrome 120 or later, open `chrome://extensions` and turn on **Developer mode**. In Radian, open the **Extensions** menu and choose the option to load an unpacked extension.
3. Choose **Load unpacked** and select the unzipped folder that contains `manifest.json`. Keep that folder where it is, since the browser loads the extension from it.
4. Refresh any YouTube tabs you already had open.

## Use it

Open a regular YouTube video with English and Japanese caption tracks. Click **EN/JA** next to YouTube's player controls to show both. Click it again to return to YouTube's captions.

![A cream tooltip shows the reading としょかん above 図書館.](docs/furigana-hover.png)

Hover over a kanji word to see its reading. The dictionary runs in your browser. It can miss names and unusual readings. The screenshots show the extension running on a demo player with sample captions.

## If the button is missing

Check YouTube's subtitle menu for both English and Japanese. The extension uses tracks that already exist on the video, including auto-generated tracks. It does not request auto-translation.

If **EN/JA** appears but the tracks fail to load, turn on YouTube's **CC**, wait for a caption, then try **EN/JA** again. This gives the extension another way to load the tracks through YouTube's player. Try [Stanford's commencement video](https://www.youtube.com/watch?v=UF8uR6Z6KLc) if you need a video with both tracks.

## Privacy and credits

The extension runs on desktop YouTube and requests captions from YouTube. Kuromoji looks up readings in your browser. The extension collects no analytics and requires no separate account.

- [Kuromoji 0.1.2](https://github.com/takuyaa/kuromoji.js), with its [license](vendor/kuromoji/LICENSE-2.0.txt) and [dictionary notices](vendor/kuromoji/NOTICE.md). The bundled browser loader normalizes extension URLs for local dictionary requests.
- [Zen Maru Gothic](https://github.com/googlefonts/zen-marugothic), bundled under the [SIL Open Font License](fonts/OFL.txt).

YouTube is a trademark of Google LLC. This extension is independent.

## Load Japanese subtitles on Miruro

Open an episode on `www.miruro.cx`. Keep English enabled in the player's Captions menu and click **Load Japanese subtitles** in the upper-right corner of the video. Select a UTF-8 `.srt` or `.vtt` for that episode. Japanese appears above the English captions, and you can hover over kanji for readings.

Use **Delay (s)** if the timing is off. A positive value shows the Japanese later. Each file stays in the browser tab and clears when you switch episodes.
