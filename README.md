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

Check YouTube's subtitle menu for both English and Japanese. The extension uses tracks that already exist on the video, including auto-generated tracks. A video that has only a Japanese track gets no button.

If **EN/JA** appears but the tracks fail to load, turn on YouTube's **CC**, wait for a caption, then try **EN/JA** again. This gives the extension another way to load the tracks through YouTube's player. Try [Stanford's commencement video](https://www.youtube.com/watch?v=UF8uR6Z6KLc) if you need a video with both tracks.

## When the English is out of step

Some uploaded English tracks put their lines on the wrong Japanese timestamps. A dropped line moves every later line one slot early, so the English can end up a minute or more ahead of the Japanese.

The extension checks the English against YouTube's auto-translation of the Japanese track, which has the same timing as the Japanese. A line that matches the auto-translation at its own time stays where it is. A line that matches it somewhere else moves there. If too few lines match anywhere, the extension shows the auto-translation instead of the uploaded English. Hover over **EN/JA** to see whether it moved lines or switched to the auto-translation.

English past the end of a short Japanese track is left alone. To run the alignment tests, use Node 20 or later:

```bash
node --test
```

## Privacy and credits

The extension runs on desktop YouTube and requests captions, including the English auto-translation of the Japanese track, from YouTube. Kuromoji looks up readings in your browser. The extension collects no analytics and requires no separate account.

- [Kuromoji 0.1.2](https://github.com/takuyaa/kuromoji.js), with its [license](vendor/kuromoji/LICENSE-2.0.txt) and [dictionary notices](vendor/kuromoji/NOTICE.md). The bundled browser loader normalizes extension URLs for local dictionary requests.
- [Zen Maru Gothic](https://github.com/googlefonts/zen-marugothic), bundled under the [SIL Open Font License](fonts/OFL.txt).

YouTube is a trademark of Google LLC. This extension is independent.
