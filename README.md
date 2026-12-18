# LumiLive

**English** · [日本語](README.ja.md) · [繁體中文](README.zh-TW.md) · [한국어](README.ko.md)

LumiLive is a public virtual concert venue. Take a seat in a Three.js audience, watch the show through the official YouTube player, and wave penlights together with everyone else in the house.

[Enter LumiLive](https://lumilive.4yuying.tech/) · [Try a vertical singing stream](https://lumilive.4yuying.tech/#N6iEdW5cpzk?t=0) · [See 34 screen sizes](docs/screen-sizes.md) · [Set up YouTube live chat](GOOGLE_CHAT.md)

![Penlights in the LumiLive audience, with playback, cheer, beat and view controls](docs/audience.jpg)

## Run it locally

Use Node.js 24 and a browser with WebGL 2. Install the dependencies and start the dev server.

```sh
npm ci
npm run dev
```

Open the `http://localhost:<port>/` address printed in the terminal. Keep the localhost host name: YouTube may refuse to play when the page is opened by IP address. YouTube also needs network access and the page's origin, so keep the browser's cross-origin Referer. If embedded playback is blocked, use the YouTube link at the bottom left to watch the original video.

### Shows

- The default show is [Princess Viral](https://www.youtube.com/watch?v=88dUBcRyO8w). Click **Setlist** next to the singer's name at the bottom left to switch between stage videos, landscape streams, vertical streams and other videos. Open **Chapters** under a show to jump to a song and keep playing the whole video from there. The song title, lights and beat at the bottom left follow the chapter.
- [YouTube Music Weekend 12.0](https://www.youtube.com/watch?v=E_DAFCbFGzs) has five songs and an MC.
- [YouTube Music Weekend 10.0](https://www.youtube.com/watch?v=9AmTzWOnS3U) (`#9AmTzWOnS3U`) plays as a whole show or as five chapters. The cut points follow the timestamps in the video's comments and the scene changes, and the first chapter starts at the beginning to keep the opening. Without tab colour capture, songs that appear in both shows use the lighting of their own performance.
  - 0:00 絶対零度
  - 3:15 アルテマ
  - 7:49 あいつら全員同窓会
  - 12:05 ロクデナシテンシ
  - 15:04 HYPE SEEKER
- [音ノ乃のの 3Dお披露目会](https://www.youtube.com/watch?v=AMzDN9SFJvw) is split into 15 chapters: 6 songs, talk, a photo session and the ending. The cuts follow a [timeline written by a viewer](https://www.youtube.com/watch?v=AMzDN9SFJvw&lc=Ugzz2Nmdl9XfDFfFtm94AaABAg) and the scene changes. Add `#AMzDN9SFJvw?t=2013` to start at 〈Booo!〉 at 33:33.
- [ののの音々ネ！ LIVE version](https://www.youtube.com/watch?v=SJ-MTir6zNU) plays on its own. In both videos the side curtains and light colours follow playback. Without tab colour capture, the venue changes the left, right, overhead and stage-edge colours at the video's main scene changes.
- Landscape singing streams: [70万人耐久](https://www.youtube.com/watch?v=tIBG9ymUNFU&t=3908s), [音ずれの訪れですか？](https://www.youtube.com/watch?v=i9igSuaWcE4), [音ズレの訪れ](https://www.youtube.com/watch?v=Gv52cL0bmTk), [3D で 歌 う](https://www.youtube.com/watch?v=2nFCvxTjr-Q) and a selection from [残響散歌](https://www.youtube.com/watch?v=qKUB-P6qfAU&t=358s). Vertical: [今宵歌い狂う](https://www.youtube.com/watch?v=N6iEdW5cpzk&t=5992s). The built-in timelines are in `src/setlist.ts`. Some streams include talking, so times are approximate. Other videos can be split by pasting a viewer's timeline.
- **Request stream** in the setlist, or `#DD882w-CWFI` at the end of the URL, opens a [vertical stream](https://www.youtube.com/live/DD882w-CWFI). Vertical and landscape streams share one stage. Vertical video is centred on the player area; the blue-violet and rose stages each have two pairs of speakers scaled to the screen and control widths, and the side glow and soft focus only touch the stage the site draws. Content outside the original frame cannot be recovered, so seams may show when the singer moves or the camera cuts.

### Playback

- **Setlist** in the player bar opens upwards and marks the current chapter. Beside the video it only grows as tall as its contents. Click **Setlist** again, the close button or Esc to close it. On small phones the setlist temporarily hides the cheer buttons and view menu, while play, pause and seeking still work. Rotating the screen rearranges the venue and keeps the same player.
- The song title sits with the playback controls at the bottom left. Drag the progress bar, or press J, K and L to go back 10 seconds, play or pause, and skip 10 seconds. With **Autoplay** on, the audience applauds at the end and the next video starts straight away; penlights come back once it plays. **Calm mode** is on by default. About 1.2 s after playback starts the toolbar fades out; tap the audience, move the mouse or press Esc to bring it back, and it fades again after about 2.8 s without input. It stays while paused, while a menu is open, while holding a cheer, during first-visit tips, and while using chat or microphone beat tracking.
- **Hide video controls** is on by default (except for live links you paste with chat). It uses the [official YouTube parameters](https://developers.google.com/youtube/player_parameters) to hide the progress bar, volume and settings. YouTube decides when its title, centre play button and native notices appear. Following the [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies), the player keeps its links and interaction. You can bring the controls back in settings; switching rebuilds the player and tries to keep your position. If the browser blocks autoplay, press play at the bottom left once more.
- 「70万人耐久」, 「残響散歌」 and 「今宵歌い狂う」 start from a preset time. If starting hits [YouTube playback error 5](https://developers.google.com/youtube/iframe_api_reference#onError), the venue retries once from the beginning of the same video. 「残響散歌」 then plays the whole show, while the setlist and share links keep the selection. Custom setlists, manual seeking and interruptions during playback do not trigger this retry.
- If a video still won't play, the circular arrow at the bottom left retries at the same position. **Skip to next video** works even with autoplay off and skips every chapter of the same video. **Play from start** only restarts this viewing. The YouTube link at the bottom left includes the time of the error, so you can continue on YouTube; it also opens videos that block embedding (error 101 or 150). Autoplay skips videos that cannot play.
- On wide desktop screens, vertical streams can open [YouTube's native live chat](https://support.google.com/youtube/answer/2524549) from the speech bubble. In calm mode the chat starts collapsed.
- **Settings → Preview front-row comments** shows three sample comments, marked as previews, above the audience, on your own screen only. To read and send real YouTube comments, see [Google sign-in and Vercel setup](GOOGLE_CHAT.md). Without it, desktops keep the native chat and phones and small windows link to YouTube.
- You first see the stage from the audience, then move to your own seat. Drag across the audience or move the mouse to lean, and use the bottom right to adjust your eye height or pick one of six views. Press H to hide the interface. The full-screen button at the top right keeps the venue around the video.
- The first setting offers 繁體中文, 日本語, English and 한국어. On the first visit the live site picks the language from the visitor's country (Traditional Chinese for Taiwan, Hong Kong and Macau; the local language for Japan, Korea and the main English-speaking countries) and otherwise follows the browser. Your own choice is remembered. Switching keeps your playback position; YouTube's own interface language applies the next time the player loads.

### Cheering and effects

- Press 1 to 4 or click a cheer button. **Wave** makes the people around you raise their penlights row by row in a wave towards the stage. **Love** sends pink light from the centre to both sides, with heart-shaped sparkles rising between the seats. **Clap** makes the whole audience lower their penlights and clap, and some of them strike golden sparks between their palms. **Starlight** twinkles the penlights from near to far into a sea of stars.
- The audience is 1,898 people who keep their arms out of each other's way: hands, arms and penlights do not pass through neighbours' heads or arms while waving, clapping or raising their hands.
- Stage smoke hangs above the audience and beams leave trails in it. The house lights come up about 1.2 s after pausing. Chapters of the same show are separated by a short blackout. When moving to the next video the stage lights dim while it loads and fade back in once it plays, so the room never cuts to black. Effects are chosen per video and chapter from the show, tempo and chapter name: concerts and fast songs get sparks and lasers at the stage edge, ballads and MCs get no sparks, and long streams are more restrained. Once microphone beat tracking or tapping measures a tempo, effects follow the measured tempo within a few seconds. A tempo exactly half or double the preset counts as the same tempo. Many people tap every other beat, so a measurement under 100 BPM only switches to ballad mode when the preset is also slow. Changing songs, **Reset** or turning off microphone tracking returns to the preset tempo. Confetti fires when a video ends, and a sudden brightening in the video flashes warm light over the audience, at most once every 0.4 s. **Stage effects** in settings can be full, soft or off.
- Lights on the truss above the video and on the side towers sweep across the audience, reaching the seats every few phrases, on a sudden brightening, or when the heat bar fills. Beams only appear around the video and fade out before its edge, so they never cover it. In fast songs CO2 jets fire from the stage edge on a sudden brightening or a full heat bar, and the fastest songs also fire at their start. Ballads lay low fog in front of the stage; MCs get neither. The site cannot hear the video, so timing comes from tempo, chapters and light changes. With **Microphone beat tracking** on, the first strong beat after three seconds of quiet also triggers them (tapping does not). **Beams towards the audience** and **CO2 and low fog** can be turned off in settings and are on by default.
- Everyone's cheers fill the heat bar under the cheer buttons. When it is full, the stage fires this song's sparks, confetti and lasers, and it cannot trigger again for 45 s. When you wave, two lights above the audience point at your seat. **Reduce motion** turns off these effects, beams, CO2, low fog, flashes and the heat bar, keeping only still smoke.
- On the first visit, three tips appear in turn beside the player bar, cheer buttons and view button, explaining how to start, cheer and change views, and outline the button they point at. They never cover the video or block clicks, don't come back once seen, and can be replayed in **Settings → Quick start**. When a phone is held sideways there is no room beside the video, so they wait until you rotate back or do what the tip says. Settings are grouped into General, Lights and effects, Cheer beat, Display and comfort, Comments and Quick start, and on desktop the cheer buttons show their 1–4 shortcuts.
- **Settings → General → Pre-show reminders** is on by default. Each new tab shows three text reminders beside the video before the show. **Skip** or starting playback closes them, and reloading the same tab does not repeat them.
- Hold **Wave** or **Clap** to repeat on the beat; release or move off the button to stop. The handheld penlight fades from a blue grip to a purple tip by default, and you can pick one of seven colour sets on entry. **Reduce motion** keeps the button highlight and turns off the cheer animation.
- Long-press **Colour** and slide left or right to recolour your penlight and the whole audience live: right for the next colour, left for the previous, cycling through seven. Release to choose; a short press also picks a colour. In multiplayer rooms only the colour you release on is shared, and other people keep their own choice.
- Click the sound-wave icon or open **Settings → Cheer beat** to pick **My penlight** colour without re-entering. **Follow the house** returns to the house colour. Changing song, chapter or an automatic colour change clears your manual choice.
- **Sign in to enter**, choose a nickname and penlight, then **Join the audience** to cheer with people watching the same video in the same block. Open a second tab to try it. Changing video leaves the block and enters the next show under the same nickname. **Sit locally only** cheers privately without showing your nickname.
- Each block has 240 seats that real people can take over; virtual spectators fill the rest. After reloading you enter your nickname again. Rooms live only in server memory, with no passwords, permanent accounts or cross-device identity.
- Everyone controls their own YouTube position, volume and playback. Cheers are sent live, but video is not force-synchronised.
- **Settings → Cheer beat → Encore** is on by default. When the last song in the setlist ends, the whole house claps 80 times a minute and 「アンコール」 appears around the video. Press **Clap** or 3 to join. After 16 beats the stage lights come up; nothing replays and no sound plays. **Stop encore**, playing or changing songs ends it. With **Reduce motion** only static text appears.

## Your own setlist and sharing

1. Click **Setlist** at the bottom left and choose **Other**. The first song opens the add form straight away; after that, press **Add song**.
2. Paste an HTTPS YouTube video, live stream, short link or embed code, pick from **Built-in shows**, or use **Use the current song**. Built-in videos set their orientation automatically; for others choose 16:9 or 9:16. Leave the title empty to use the built-in song name. Embed code is only read for its URL; the site never runs its HTML.
3. `t` or `start` in the URL sets the start, and `end` is the end time in seconds from the start of the video. Shows with built-in timelines let you pick a single chapter from the menu, which ends at the start of the next one. **Use the current song** selects the current chapter first. Choose **To the end** to play from the URL's start to the end of the video.
4. The stage can be Auto, Starry night, Crimson, Blue-violet, Rose, Ice blue or Lavender. **House penlights** offers Follow the stage, seven presets and a custom colour. **Cheer colour wave** is on by default and recolours from the front rows to the back when the song starts. Songs without a colour keep the venue's colours. With the wave off or **Reduce motion** on, the colour changes at once.
5. **Add to setlist** keeps the current playback; **Add and play** switches straight away. The **⋯** next to a song edits, moves up, moves down or removes it, and removal can be undone at once. Changing only the name, stage or colour keeps your position. Autoplay plays through to the last song, and loops only when **Encore** is off. Returning to a built-in show uses its built-in order.
6. **Share** copies a setlist link; if the clipboard is unavailable, copy the field by hand. The link starts at the first song and includes song order, video IDs, orientation, start and end, titles, scenes and penlight settings. If you saved light colours to the setlist, it also includes the venue colour codes for each time. It contains no sign-in data, playback position, microphone, tab permissions or comments. Anyone with the link can read these songs, so keep private information out of the names.
7. Setlists are kept in the tab's `sessionStorage`. Sharing a link, or opening one in the same tab, makes an independent copy, so share again after editing. Reloading keeps the tab's edits. Copy the link before closing the tab to open it next time.

### Adding many songs from a timeline

In **Other → Add song**, paste a video URL or choose **Use the current song**. Open **Add from timeline**, then choose **Use built-in chapters** or paste one song per line. `m:ss`, `h:mm:ss`, full-width digits, titles before or after the time, and explicit ranges are supported, up to 100 chapters per batch. All times count from the start of the video.

```text
0:00 絶対零度
3:15 アルテマ
7:49 あいつら全員同窓会
12:05 ロクデナシテンシ
15:04 HYPE SEEKER
```

Tick the chapters you want, choose a scene and penlights, then **Add to setlist** or **Add and play**. Check times and titles before adding. Each time marks the end of the previous chapter, so unticking a talk does not merge it into the song before. A last chapter without an end plays to the end of the video. Chapters of the same show play through the same player by seeking, so the video does not reload.

The live site can optionally [search public YouTube timelines](GOOGLE_CHAT.md#公開時間軸查詢選用): read the notes, then pick a list from the top comments. Without a server key, built-in and pasted timelines still work. Text pasted from comments is only parsed inside the form, so check the titles before saving and sharing.

## Live chat

- After setting the public `VITE_GOOGLE_CLIENT_ID` and rebuilding, viewers can choose **Sign in with Google** in live chat. The YouTube channel shown when authorising with Google is the posting identity. Switching streams clears that authorisation and the draft. Nickname entry and Google authorisation are independent.
- With **Show front-row comments** on, the site reads recent text messages and shows a selection. Bubbles follow virtual seats, one to three at a time, and keep the author and a YouTube link. Seats are only visual. Full messages, paid messages and special stickers stay in YouTube's native chat.
- With the side panel collapsed, type from **Say** in the cheer bar. **Send publicly** or Enter posts to that stream publicly, after re-checking the chat ID. Your own bubble appears only after YouTube confirms the message. Network errors keep the draft and nothing is resent automatically. Ended streams, member-only or subscriber-only chat, slow mode or moderation can affect posting.
- `src/youtube-chat.ts` calls the YouTube Data API directly with a short-lived Google Identity Services token, kept only in tab memory. Messages, authorisation and channel information never pass through the venue server. You can revoke access from the chat at any time. See the [privacy policy](public/privacy.html).
- The [official YouTube API](https://developers.google.com/youtube/v3/live/docs/liveChatMessages) only provides chat during live streams. For replays, load JSON, CSV or TSV you have the right to use in **Settings → Front-row comment replay**. Times count from the start of the video, in seconds or `mm:ss` / `h:mm:ss`, decimals allowed. By default the file must match the current video and is cleared when the video changes. Without a file, watch YouTube's native chat replay where available.
- **Follow the setlist** lets you load several files, or one table covering several videos, matched by video ID. Changing video or seeking back clears old bubbles and re-syncs. Up to 5 MiB per file, 15 MiB per load, 50,000 messages per video, and 10 videos or 100,000 messages per tab. Files stay in local tab memory and are cleared when removed, reloaded or the tab closes.

```csv
videoId,time,author,text
N6iEdW5cpzk,1:39:52,Lumi,🩵
tIBG9ymUNFU,1:05:08,海星,👏
```

```json
{"videoId":"E_DAFCbFGzs","messages":[{"time":590.5,"author":"Lumi","text":"🩵"}]}
```

## Beat tracking and show lighting

- **Beat** at the bottom right picks the rhythm source. By default the beat comes from the song's estimated BPM, YouTube's playback position and speed. The whole house shares one beat and waving direction, with slight delays between rows. Normal mode changes direction every beat, calm mode every two beats.
- With speakers, turn on **Microphone beat tracking** and allow the browser to listen. The music then drives the audience's waving speed, your penlight and the stage light pulses. Audio is analysed live on your device and never stored or uploaded. Listening stops when you turn it off, switch to tapping, or hide or close the tab.
- The bar in settings shows strong beats. After 4–6 seconds of steady input the penlights lock onto the drums, lifting and brightening on strong beats; calm mode keeps its slow sway. With headphones, choose **Tap 4 times**; the last tap sets the beat. **Reset** or changing songs clears a tapped tempo.
- `src/tempo.ts` estimates 70–200 BPM and beat times from spectral change, falling back to the preset tempo without a steady rhythm. Talking, room noise and syncopation can confuse it. Beat tracking only affects local animation. Browser microphone access needs localhost or HTTPS.
- **Ambient light follows the video** is on by default. Where [Region Capture](https://developer.chrome.com/docs/web-platform/region-capture) is supported, go to **Settings → Venue tone → Auto → Sync tab colours** and choose only the current LumiLive tab. Once allowed, the site analyses low-resolution colour from the stage area on your device up to five times a second, without recording or uploading, and without the microphone.
- With tab colour capture, lighting is split into left, right, overhead and stage-edge zones, and beams, reflections, scenery and audience follow the nearest zone. Colours are estimated from the reduced image you allowed; subtitles, camera cuts or player notices can affect them.
- Without tab sync, on unsupported devices or when colours can't be read, the built-in timeline and scene colours are used. You can pick blue-violet, ice blue, pink, red, warm gold or white by hand; it returns to Auto when the show changes. A house penlight colour you choose takes priority over venue lighting.
- `src/house-beams.ts` sweeps light over the audience and simulates haze, lens glow and rim light on the people. Lower **Stage beams** or turn on **Reduce motion** to stop the sweeps. All lighting is drawn behind the native player.

### Bringing the lights to your phone

1. On a computer, turn on **Settings → Venue tone → Auto → Sync tab colours** and choose the current LumiLive tab. Tick **Record this show's colours**, then play. It is unticked by default.
2. While playing, one preset venue colour code is recorded every two seconds for each of the left and right sides, ceiling and stage edge, from 16 colours per zone; very long sections change colour less often. Pausing, buffering, switching video and turning off tab sync pause recording. Videos are kept separately, and reloading or closing the tab clears the draft.
3. Press **Save to my setlist**. When an **Other** song is playing, it updates that entry and keeps earlier recorded times, with new colours winning for the same time; from a built-in show it adds a new entry. Click **Setlist**, open **Other → Share**, and open the link on your phone. Auto mode switches the saved colours by time and uses the original scene where nothing was recorded. Manual tone and live tab colours take priority. The colour timeline in a link may reveal which parts you watched, so share it only with people you trust.
4. To remove it, choose **⋯ → Edit** on the song, untick **Keep saved colours** and save. Links shared before still contain the original settings.

## Stage and media

- `src/player-layout.ts` places the video and its glow on the same whole-pixel grid, based on the venue space and control bar. When there is room, landscape video is sized in 16 × 9 steps and vertical in 9 × 16 steps, so rounding never leaves a thin line at the bottom. [YouTube requires a player of at least 200 × 200](https://developers.google.com/youtube/terms/required-minimum-functionality). When vertical video has less than 356 px of height, or landscape less than 356 px of width, the player may show narrow black bars.
- `src/stage-diffusion.ts` softens the stage beneath each video inside the WebGL venue. Vertical video also gets a graduated blur at the sides, wider near the shoulders. It only samples the scene the site draws; the video and controls stay sharp.
- `src/venue.ts` uses an off-axis projection so penlights, the curved apron and the truss show different amounts of parallax. With a phone sideways on a vertical stream, the side seats rise and leave the stage edge clear in the middle. The video itself is the original 2D camera.
- Front-row penlights sweep past the side light rigs and stage steps. Audience arms adapt their arc to their seat and the video edge. The first-person penlight swings in from the side on wide screens and from below when space is short, keeping the whole YouTube player visible.
- `src/player.ts` keeps a single official YouTube iframe. The site does not download, reproduce or separately play any audio or video. Beams, penlights and venue interface stay outside the player area, following the [YouTube player requirements](https://developers.google.com/youtube/terms/required-minimum-functionality).
- `src/studio.ts` draws extended scenery for fixed-camera streams so the white platform, penlights and diamond-shaped overhead lights continue to both sides. `src/cues.ts` and `src/lighting.ts` choreograph the glow and floodlights outside the player. Thumbnails, control bars, subtitles and camera changes can make the edges noticeable; lower beam strength or reduce motion in settings.
- Vite dev and preview use `/room`; the live site uses `/api/room` over [Vercel WebSocket](https://vercel.com/docs/functions/websockets). The browser only connects when the entry form opens, and rooms are grouped by a SHA-256 digest of the video ID. Closing the panel without sitting, or leaving your seat, disconnects. Multiplayer seats reconnect automatically after a dropped connection, and the seat number may change. On the live site, block numbers belong to temporary instances, which are independent of each other. YouTube chat works separately. Before public use, check the [ミリプロ guidelines](https://milpr.com/guideline) and the applicable playback rights.

## Testing

```sh
npm run build
npx playwright install chromium
npm test
node tests/microphone.mjs
```

The tests cover nickname validation, seat reuse, reconnection, cross-tab cheers, tempo estimation, four languages, calm mode, phone rotation, player sizes, the projection of the four speakers, chapter autoplay, the audience layout, and setlist editing and sharing between two independent viewers. Light-colour and microphone integration tests use synthetic colour patches and drum beats and never capture a real screen or microphone. `tests/chat.mjs` simulates Google sign-in and YouTube responses to test front-row bubbles, duplicate messages, public posting, permission errors, stream changes and phone use. Automated tests never send public messages. Real authorisation, stream availability and public comments need a separately authorised test stream.
