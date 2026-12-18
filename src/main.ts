import {
  createElement,
  Settings,
  UserRound,
  Maximize,
  Minimize,
  EyeOff,
  Eye,
  Camera,
  ArrowUpRight,
  ChevronUp,
  X,
  Check,
  Ticket,
  AudioLines,
  ListMusic,
  Play,
  Pause,
  RotateCcw,
  SkipBack,
  SkipForward,
  LogOut,
  type IconNode,
} from 'lucide'
import { StagePlayer, linkedSong, songs, watch } from './player'
import { Playlist } from './playlist'
import { timestamp, transport } from './transport'
import { PlayerLayout } from './player-layout'
import type { Mood } from './cues'
import { effectModes, profileNames, type EffectMode } from './show-profile'
import { Room, type Cheer } from './room'
import { stickColors as colors, blueEnd, violetEnd } from './penlight-colors'
import { Venue, views, seatStart } from './venue'
import { cheerButtons, react } from './reactions'
import { cheerControls } from './cheer-controls'
import { detectLocale, locale, languages, setLocale, t } from './i18n'
import './style.css'
import './locale.css'
import { directChat, entryAuthorization, expired, loadIdentity } from './youtube-chat'
import { updateChat } from './live-chat'
import { AudienceChat } from './audience-chat'
import { ReplayChat } from './replay-chat'
import { TabLight } from './tab-light'
import { quietControls } from './quiet'
import { Guide } from './guide'
import { Preshow } from './preshow'
import { StageNote } from './stage-note'
import './controls.css'
import './mobile.css'
import './song-menu.css'

// Keep native editing menus available for links, nicknames and chat input.
for (const name of ['contextmenu', 'dragstart']) {
  document.addEventListener(name, (event) => {
    if (event.target instanceof Element && !event.target.closest('input:not([type=range]), textarea, [contenteditable=true]'))
      event.preventDefault()
  })
}

await detectLocale()

const el = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const icons: Record<string, IconNode> = {
  settings: Settings,
  user: UserRound,
  ticket: Ticket,
  audio: AudioLines,
  play: Play,
  restart: SkipBack,
  skip: SkipForward,
  expand: Maximize,
  hide: EyeOff,
  show: Eye,
  camera: Camera,
  list: ListMusic,
  out: ArrowUpRight,
  up: ChevronUp,
  close: X,
}
for (const icon of document.querySelectorAll<HTMLElement>('[data-ico]'))
  icon.replaceWith(createElement(icons[icon.dataset.ico!]))
const room = new Room(undefined, false)
const panel = el('#panel'),
  contents = el('#contents'),
  status = el('#status')
const artist = el<HTMLAnchorElement>('#artist')
const playerNote = new StageNote(el('#player-note'))
let pendingMessage = 0
function notice(text: string, forPlayer = false) {
  clearTimeout(pendingMessage)
  status.textContent = forPlayer ? '' : text
  if (forPlayer) {
    playerNote.node.textContent = text
    playerNote.show()
  } else playerNote.hide()
  if (text) pendingMessage = window.setTimeout(() => notice(''), 3000)
}
const player = new StagePlayer(el('#screen'), (text) => notice(text, true))
const playlist = new Playlist(player)
// A pasted playlist can change just the URL fragment. Treat that like
// opening the link in a new tab, with no unexpected autoplay or sound.
function followLink() {
  const id = location.hash.slice(1).split('?')[0]
  if (!id || linkedSong(location.hash) || songs.some((song) => song.id === id)) location.reload()
}
// Two independent playlists can start with exactly the same song and
// therefore end up with the same fragment once their links are imported.
const listKey = history.state?.queue?.key
function restoreList(event: PopStateEvent) {
  if (event.state?.queue && event.state.queue.key !== listKey) location.reload()
}
window.addEventListener('hashchange', followLink)
window.addEventListener('popstate', restoreList)
const layout = new PlayerLayout(el('#screen'))
layout.onPlayerSize = (width, height, inset) => player.resize(width, height, inset)
let venue: Venue | null = null
try {
  venue = new Venue(el('#arena'), layout, player, room)
} catch (error) {
  console.error(error)
  el('#venue').classList.add('flat')
  layout.onResize = () => layout.fit(player.song, 0.58)
  notice(t('無法啟動 WebGL，已切換為一般播放。'))
}
const audience = new AudienceChat(venue)
const replay = new ReplayChat(player, audience)
const tabLight = venue && new TabLight(venue, player, (track) => playlist.saveLights(track))
let autoNext = true
let encoreEnabled = true
let finaleTimer = 0
function cancelFinale() {
  if (!finaleTimer) return
  clearTimeout(finaleTimer)
  finaleTimer = 0
  venue?.clearStreamers()
  el('#venue').classList.remove('finale')
}
el('#stop-encore').onclick = () => venue?.stopEncore()
const advancing = new Set<string>()
const disposeQuiet = venue && quietControls(player, venue, () => closePanel(false))
if (venue) {
  venue.onClimax = () => notice(t('全場熱度爆表！'))
  // Keep the effects hint true to the stage, as a tapped tempo retunes it.
  venue.onProfile = () => {
    const hint = document.getElementById('effects-hint')
    const text = effectsHint(venue.effects)
    if (hint && hint.textContent !== text) hint.textContent = text
  }
}
const playback = el<HTMLButtonElement>('#playback')
const fromStart = el<HTMLButtonElement>('#from-start')
const skipVideo = el<HTMLButtonElement>('#skip-video')
const failure = el('#playback-error')
const nextVideo = () => playlist.next(new Set([player.song.id]))
const controlsBar = transport(player, !!venue)
const guide = new Guide(el('#venue'), () => player.state === 'playing')
const preshow = new Preshow()
function updateArtist() {
  const failed = player.state === 'error' || player.failedSeek !== undefined
  const at = failed ? Math.floor(player.failedSeek ?? player.position) : player.track.start
  const label = 'YouTube'
  artist.href = watch(player.song, at)
  artist.firstChild!.nodeValue = label + (failed && at ? ' ' + timestamp(at) : '') + ' '
  artist.title = t('在 YouTube 觀看官方演出')
}
// Starting the show is what the first tip asks for, not a refresh mid-show.
let wasPlaying = false
function updatePlayback() {
  const state = player.state
  if (state === 'playing' || state === 'buffering') preshow.finish()
  if (state !== 'ended') {
    venue?.stopEncore()
    cancelFinale()
  }
  if (state === 'playing') {
    advancing.clear()
    if (!wasPlaying) guide.done(0)
  }
  wasPlaying = state === 'playing'
  updateArtist()
  const playing = state === 'playing' || state === 'buffering'
  const ended = state === 'ended'
  const failed = state === 'error'
  playback.dataset.state = state
  playback.disabled = state === 'loading'
  fromStart.hidden = !player.canStartOver
  el('#from-start span').textContent = t('從頭播')
  fromStart.title = fromStart.ariaLabel = t('從影片開頭播放')
  el('#rewind').hidden = el('#forward').hidden = failed
  el('#progress').hidden = failed
  failure.hidden = !failed
  failure.textContent = player.failureLabel
  skipVideo.hidden = !failed || !nextVideo()
  skipVideo.title = skipVideo.ariaLabel = t('跳到下一支影片')
  playback.ariaLabel = t(playing ? '暫停' : failed ? '重試播放' : ended ? '重新播放' : '播放')
  playback.title = playback.ariaLabel + ' (K)'
  playback.replaceChildren(createElement(playing ? Pause : ended || failed ? RotateCcw : Play))
  controlsBar.refresh()
}
player.onStatus = updatePlayback
function togglePlayback() {
  if (!playback.disabled) preshow.finish()
  // A retry takes precedence over a pending auto-skip, even if it fails too.
  if (player.state === 'error' || player.state === 'blocked') advancing.clear()
  player.toggle()
}
playback.onclick = togglePlayback
skipVideo.onclick = () => {
  advancing.clear()
  notice('')
  advance(true)
}
fromStart.onclick = () => {
  advancing.clear()
  player.startOver()
  updateTrack()
}
let stick = colors.藍紫
let reduced = venue?.reduced ?? true
document.body.classList.toggle('reduced', reduced)
let pendingJoin: { before: Room['self']; picked: boolean; form: HTMLFormElement } | undefined
let opened = ''
let previousFocus: HTMLElement | null = null
let lastBroadcast = -Infinity
document.body.style.setProperty('--stick', stick)
if (venue) {
  venue.palette.onChange = (color, preview) => {
    document.body.style.setProperty('--stick', color)
    refreshStickPicker()
    if (room.self && !venue!.firstPerson) updateSeatColors()
    // Publish only the colour kept on release, even on a fast swipe.
    if (preview) return
    stick = color
    if (pendingJoin) pendingJoin.picked = false
    else room.setColor(color)
  }
}
function cheer(key: Cheer) {
  const person = room.self ?? { id: '', name: t('訪客'), seat: 1, color: stick }
  react(venue, person, key, true, reduced)
  guide.done(1)
  // Keep local feedback immediate even when the room is slow.
  const now = performance.now()
  if (room.self && !room.solo && now - lastBroadcast >= 125) {
    room.cheer(key)
    lastBroadcast = now
  }
}
const disposeCheers = cheerControls(el('#cheers'), cheer, venue?.rhythm, venue ? slideColors : undefined)
const stickButton = el('#stick-color')
stickButton.hidden = !venue
stickButton.style.setProperty('--swatches', Object.values(colors).join(',') + ',' + colors.藍紫)
room.onCheer = (person, kind) => {
  if (person.id !== room.self?.id) react(venue, person, kind, false, reduced)
}

function nowPlaying() {
  const title = player.displayTitle
  el('#title').textContent = title
  updateArtist()
  controlsBar.refresh()
  for (const row of contents.querySelectorAll<HTMLButtonElement>('[data-chapter]')) {
    const list = row.closest('details')
    const active =
      list?.dataset.video === player.song.id &&
      list.dataset.entry === player.song.entry?.toString() &&
      Number(row.dataset.chapter) === player.chapter?.start
    row.setAttribute('aria-current', String(active))
  }
}
player.onChapter = nowPlaying
function updateTrack() {
  if (entryAuthorization.switchVideo(player.song.id)) resetEntryLogin()
  room.selectStage(player.song.id)
  playlist.onSelection()
  nowPlaying()
  if (!venue) document.body.style.setProperty('--stick', player.song.sticks ?? stick)
  tabLight?.switchVideo()
  el('#venue').classList.toggle('portrait', !!player.song.portrait)
  updateChat(audience, player.song.chat ? player.song.id : undefined, !venue?.quiet)
  replay.switchVideo()
  layout.measure()
}
function advance(skipFailedVideo = false) {
  if (!autoNext && !skipFailedVideo) return
  const next = skipFailedVideo ? nextVideo() : playlist.next(advancing)
  if (!next) return
  if (!skipFailedVideo) advancing.add(next.id)
  player.change(next)
  if (venue) venue.mood = 'auto'
  updateTrack()
  // A transition should not discard a half-filled song or colour edit.
  if (opened === 'songs' && !contents.querySelector('#open-stream')) showPrograms()
}
function finishFinale() {
  cancelFinale()
  if (player.state !== 'ended') return
  if (venue && encoreEnabled && playlist.atEnd) venue.startEncore()
  else advance()
}
player.onEnded = () => {
  const encore = venue && encoreEnabled && playlist.atEnd
  const next = autoNext && !encore && playlist.next(advancing)
  // Never interrupt adjacent excerpts in the same recording.
  if (next && next.id === player.song.id && player.song.end === next.start) return advance()
  if (!venue?.finale || venue.reduced || venue.effects === 'off') return finishFinale()
  venue.finishSong()
  if (!next && !encore) return
  el('#venue').classList.add('finale')
  finaleTimer = window.setTimeout(finishFinale, 2400)
}
// Skip unavailable recordings only during continuous playback. An explicit
// selection must stay put so the viewer can retry or open the source.
player.onUnavailable = () => {
  const failed = player.song
  if (!advancing.has(failed.id)) return
  window.setTimeout(() => {
    if (player.song === failed && player.state === 'error' && advancing.has(failed.id)) advance()
  }, 900)
}
function updateSeatColors() {
  if (!venue) return
  // Keep our own seat in sync in wide shots, without modifying remote members.
  const self = room.self
  const color = venue.palette.color
  // A first-person seat is hidden. A presence event during a drag must
  // not leave a temporary colour there when the viewer switches cameras.
  const members = self && !venue.firstPerson && self.color !== color
    ? room.members.map((member) => member.id === self.id ? { ...member, color } : member)
    : room.members
  venue.crowd.setMembers(members)
}
function updatePresence() {
  const user = room.self
  el('#login span').textContent = user?.name ?? t('登入入場')
  el('#login').classList.toggle('joined', !!user)
  el('#login svg').replaceWith(createElement(user ? UserRound : Ticket))
  el('#login').title = user ? t('我的座位') + ' · ' + seat(user.seat) : t('以暱稱登入')
  updateSeatColors()
  if (opened === 'join') {
    const submit = el<HTMLButtonElement>('#joinform button')
    submit.disabled = !room.connected
    const error = el('#error')
    error.textContent = !room.connected ? t('正在連線至觀眾席…') : ''
    if (room.error) {
      error.textContent = room.error.startsWith('All')
        ? t('座位已滿，仍可在此觀看。')
        : t('請輸入 1 至 16 個字的暱稱，避免使用特殊符號。')
    }
  }
  // The room may confirm a seat after the viewer opens a different menu.
  // Keep the colour in sync without dismissing that menu or moving the camera.
  if (room.error || !room.nickname) pendingJoin = undefined
  if (pendingJoin && user && user !== pendingJoin.before) {
    const { picked, form, before } = pendingJoin
    pendingJoin = undefined
    if (venue) {
      if (picked) venue.palette.choose(user.color)
      else room.setColor(stick)
    } else {
      stick = user.color
      document.body.style.setProperty('--stick', player.song.sticks ?? stick)
    }
    if (!form.isConnected) return
    if (venue && !before && !venue.seated) {
      venue.view = 0
      el('#view span').textContent = t(views[0].name)
    }
    closePanel()
    notice(
      before
        ? t('已更新座位') + ' · ' + seat(user.seat)
        : t('{0}，歡迎入場', user.name) + ' · ' + seat(user.seat),
    )
  }
}
function applyLanguage() {
  document.documentElement.lang = locale()
  document.title = t('LumiLive · 虛擬演唱會場館')
  el('#arena').ariaLabel = t('可拖曳變換視角的 3D 演唱會觀眾席')
  el('#settings').title = el('#settings').ariaLabel = t('設定')
  el('#expand').title = el('#expand').ariaLabel = document.fullscreenElement ? t('退出全螢幕') : t('全螢幕')
  controlsBar.localize()
  updatePlayback()
  el('#follow').hidden = !venue
  venue?.rhythm.updateButton()
  el('#songs span').textContent = t('歌單')
  el('#songs').title = t('開啟歌單')
  el('#cheers').ariaLabel = t('應援動作')
  el('#cheers').innerHTML = cheerButtons()
  // Keep the menu trigger and its listener when rebuilding the translated cheers.
  el('[data-kind=wave]').after(stickButton)
  stickButton.title = t('長按「換色」左右滑，全場一起換色。')
  stickButton.ariaDescription = stickButton.title
  stickButton.lastElementChild!.textContent = t('換色')
  el('#encore strong').textContent = t('アンコール')
  el('#stop-encore').textContent = t('停止安可')
  preshow.localize()
  el('#view span').textContent = t(views[venue?.view ?? 0].name)
  el('#hide').ariaLabel = t('隱藏介面')
  el('#hide').title = t('隱藏介面') + ' (H)'
  el('#show').ariaLabel = t('顯示介面')
  el('#show').title = t('顯示介面') + ' (H)'
  el('#close').ariaLabel = t('關閉')
  updateTrack()
  updatePresence()
}
room.onChange = updatePresence
applyLanguage()
preshow.start()

function seat(number: number) {
  return 'A-' + String(number).padStart(3, '0')
}
function closePanel(restoreFocus = true) {
  playlist.unmount()
  panel.hidden = true
  panel.classList.remove('song-menu', 'dock-menu', 'tool-menu')
  el('[data-panel][aria-expanded="true"]')?.setAttribute('aria-expanded', 'false')
  contents.replaceChildren()
  opened = ''
  room.observe(false)
  // Queue edits can add or remove the only other playable video.
  if (player.state === 'error') updatePlayback()
  // Restore the stage and toolbars together before the next pointer event.
  layout.measure()
  if (restoreFocus) previousFocus?.focus({ preventScroll: true })
}
function swatches(group: string, selected?: string) {
  const radios = Object.entries(colors).map(([name, color]) => {
    const gradient = color === colors.藍紫 ? `;background:linear-gradient(135deg,${blueEnd},${violetEnd})` : ''
    return `<input name="${group}" type="radio" value="${color}" style="--swatch:${color}${gradient}"
      aria-label="${t(name)}" title="${t(name)}" ${selected === color ? 'checked' : ''}>`
  })
  return `<div class="swatches">${radios.join('')}</div>`
}
function refreshStickPicker() {
  const picker = contents.querySelector('#stick-picker')
  if (!picker) return
  const selected = venue!.palette.selected(picker.classList.contains('quick-colors') ? 'all' : 'personal')
  for (const input of picker.querySelectorAll('input')) input.checked = input.value === selected
  picker.querySelector('button')!.ariaPressed = String(!selected)
}
function mountStickPicker() {
  const picker = el('#stick-picker')
  const quick = picker.classList.contains('quick-colors')
  picker.innerHTML = `<legend>${quick ? t('全場螢光棒') : t('我的螢光棒')}</legend>
    <button type="button">${quick ? t('自動換色') : t('跟隨全場')}</button>
    ${swatches('personal-stick')}
    <p class="fine">${t('手選顏色會保留到下次自動換色。')}</p>`
  if (quick) {
    picker.querySelector('.swatches')!.after(picker.querySelector('button')!)
    const tip = document.createElement('p')
    tip.className = 'fine'
    tip.textContent = t('長按「換色」左右滑，全場一起換色。')
    picker.append(tip)
  }
  function chooseStick(color?: string) {
    venue!.palette.choose(color, quick ? 'all' : 'personal')
    if (!reduced) venue!.wave()
  }
  picker.onchange = (e) => chooseStick((e.target as HTMLInputElement).value)
  picker.querySelector('button')!.onclick = () => chooseStick()
  refreshStickPicker()
}
function slideColors() {
  if (opened) closePanel(false)
  stickButton.classList.add('holding')
  const palette = venue!.palette
  const presets = Object.values(colors)
  return {
    step(count: number) {
      const index = presets.indexOf(palette.color)
      // From a custom shade, enter the list at the first or last colour.
      const start = index < 0 && count < 0 ? 0 : index
      const next = (start + count % presets.length + presets.length) % presets.length
      palette.previewAll(presets[next])
      if (!reduced) venue!.wave()
    },
    finish(commit: boolean) {
      stickButton.classList.remove('holding')
      palette.finishPreview(commit)
    },
  }
}
function resetEntryLogin(message = '') {
  const button = contents.querySelector<HTMLButtonElement>('.entry-google button')
  if (!button) return
  button.disabled = false
  el('.entry-google [role="status"]').textContent = message
}
function seatPicker() {
  if (!venue) return
  const group = document.createElement('div')
  group.className = 'seat-actions seat-picker'
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', t('切換視角'))
  views.slice(seatStart).forEach((v, index) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'secondary'
    btn.textContent = t(v.name)
    btn.setAttribute('aria-pressed', String(venue!.view === seatStart + index))
    btn.onclick = () => {
      venue!.view = seatStart + index
      el('#view span').textContent = t(v.name)
      if (opened === 'views') closePanel()
      else for (const option of group.children) option.setAttribute('aria-pressed', String(option === btn))
    }
    group.append(btn)
  })
  contents.prepend(group)
}
function renderJoin() {
  const editing = !!room.nickname
  contents.innerHTML = `
    <form id="joinform">
      <label for="nickname">${t('觀眾暱稱')}</label>
      <input autocomplete="nickname" id="nickname" placeholder="${t('輸入暱稱')}" required maxlength="16" />
      <fieldset>
        <legend>${t('螢光棒顏色')}</legend>
        ${swatches('color', Object.values(colors).includes(stick) ? stick : colors.藍紫)}
      </fieldset>
      <p>${t(room.solo ? '單人模式，暱稱和應援只在此分頁顯示。' : '同一場館的觀眾可以看見你的暱稱與應援動作。影片由每個人自行播放。')}</p>
      <p id="error" class="error" role="alert"></p>
      <div class="seat-actions">
        <button class="primary" type="submit">${editing ? t('儲存變更') : t('加入觀眾席')}</button>
        ${editing ? '' : '<button id="local-seat" type="submit" class="secondary">' + t('只在本機入座') + '</button>'}
      </div>
    </form>`
  seatPicker()
  el('#joinform button').prepend(createElement(Ticket))
  const name = el<HTMLInputElement>('#nickname')
  name.value = room.nickname
  let picked = false
  el('#joinform .swatches').onclick = (e) => {
    if (e.target instanceof HTMLInputElement) picked = true
  }
  const form = el<HTMLFormElement>('#joinform')
  form.onsubmit = (e) => {
    e.preventDefault()
    if (!name.value.trim()) {
      el('#error').textContent = t('請先輸入暱稱。')
      name.focus()
      return
    }
    pendingJoin = { before: room.self, picked, form }
    const color = picked ? el<HTMLInputElement>('[name=color]:checked').value : stick
    if ((e as SubmitEvent).submitter?.id === 'local-seat') room.joinLocal(name.value, color)
    else room.join(name.value, color)
  }
  if (editing) {
    const leave = document.createElement('button')
    leave.className = 'secondary'
    leave.textContent = t('登出座位')
    leave.prepend(createElement(LogOut))
    leave.onclick = () => {
      room.leave()
      closePanel()
      notice(t('已登出，可以繼續觀賞演出。'))
    }
    contents.append(leave)
  }
  if (!editing && directChat) {
    const google = document.createElement('section')
    google.className = 'entry-google'
    google.ariaLabel = t('要登入 Google 嗎？')
    const description = document.createElement('p')
    description.textContent = t('Google 登入可用於 YouTube 直播留言，也可以直接用暱稱入場。')
    const button = document.createElement('button')
    button.className = 'secondary'
    button.textContent = t('使用 Google 登入')
    const status = document.createElement('p')
    status.setAttribute('role', 'status')
    google.append(button, description, status)
    contents.prepend(google)
    let identity: Awaited<ReturnType<typeof loadIdentity>> | undefined
    const ready = () => {
      button.disabled = true
      void loadIdentity().then((sdk) => {
        identity = sdk
      }).catch(() => {
        status.textContent = t('無法載入 Google 登入，請重試。')
      }).finally(() => { button.disabled = false })
    }
    ready()
    button.onclick = async () => {
      if (!identity) return ready()
      button.disabled = true
      status.textContent = t('等待 Google 授權…')
      try {
        if (!(await entryAuthorization.request(identity, () => resetEntryLogin(t(expired))))) return
        status.textContent = t('已授權，可以用暱稱入場。')
      } catch {
        status.textContent = t('Google 登入未完成，可以重試或直接入場。')
        button.disabled = false
      }
    }
  }
  updatePresence()
}
function choices(
  items: { title: string; subtitle: string }[],
  selected: number,
  choose: (index: number) => void,
) {
  const options = document.createElement('div')
  options.className = 'camera-choices'
  items.forEach(({ title, subtitle }, i) => {
    const btn = document.createElement('button')
    btn.className = 'choice' + (selected === i ? ' selected' : '')
    btn.setAttribute('aria-pressed', String(selected === i))
    btn.innerHTML = '<div><strong>' + title + '</strong><small>' + subtitle + '</small></div>'
    if (i === selected) btn.append(createElement(Check))
    btn.onclick = () => {
      choose(i)
      closePanel()
    }
    options.append(btn)
  })
  contents.append(options)
}

function showPrograms() {
  playlist.mount(
    contents,
    (song, chapter) => {
      preshow.finish()
      advancing.clear()
      const change = song.id !== player.song.id || song.entry !== player.song.entry
      if (chapter) player.selectChapter(song, chapter)
      else player.change(song)
      if (venue && change) venue.mood = 'auto'
      updateTrack()
      closePanel()
    },
    () => {
      if (venue) venue.mood = 'auto'
      updateTrack()
    },
  )
}
const moods: Record<Mood, [string, string]> = {
  auto: ['自動', 'conic-gradient(#79e7ff, #9875ff, #ff81bf, #ffd27d, #79e7ff)'],
  violet: ['藍紫', `linear-gradient(135deg, ${blueEnd}, ${violetEnd})`],
  ice: ['冰藍', '#66dbff'],
  pink: ['粉紅', '#ff83bd'],
  red: ['紅', '#ff525e'],
  gold: ['暖金', '#ffc260'],
  white: ['白光', '#fff'],
}
function moodPicker(selected: Mood, enabled: boolean) {
  const swatches = Object.entries(moods)
    .map(
      ([value, [label, color]]) => `
        <input type="radio" name="mood" value="${value}" style="--tone:${color}"
          aria-label="${t(label)}" title="${t(label)}" ${value === 'auto' ? 'aria-describedby="mood-hint"' : ''}
          ${value === selected ? 'checked' : ''}>`,
    )
    .join('')
  return `<fieldset id="moods" ${enabled ? '' : 'hidden'}>
    <legend>${t('場館色調')}<span id="mood-name" aria-hidden="true">${t(moods[selected][0])}</span></legend>
    <div class="mood-swatches">${swatches}</div>
    <p id="mood-hint" role="status" ${selected === 'auto' ? '' : 'hidden'}></p>
    <button id="tab-light" type="button" class="secondary" aria-describedby="mood-hint" hidden></button>
    <div id="light-notes" hidden>
      <label class="line">${t('記下本場燈色')}<input type="checkbox" id="track-lights" class="switch" aria-describedby="light-note-hint"></label>
      <p id="light-note-hint" class="fine">${t('只記下播放時的場館色號和時間。存到歌單後，分享連結可讓手機跟著換燈。')}</p>
      <p id="light-length" class="fine"></p>
      <div class="beat-line">
        <button id="save-lights" type="button">${t('存到我的歌單')}</button>
        <button id="clear-lights" type="button">${t('清除暫存')}</button>
      </div>
      <p id="light-saved" role="status" class="fine"></p>
    </div>
  </fieldset>`
}
function effectChoices(selected: EffectMode) {
  return Object.entries(effectModes)
    .map(
      ([value, label]) =>
        `<option value="${value}" ${value === selected ? 'selected' : ''}>${t(label)}</option>`,
    )
    .join('')
}
// Say what the automatic choice found for the song that is playing now.
function effectsHint(mode: EffectMode) {
  const name = t(profileNames[venue!.profile.name])
  const detail = {
    auto:
      venue!.measuredTempo === null
        ? t('每首歌自動判斷，目前為「{0}」。', name)
        : t('依實測速度判斷，目前為「{0}」。', name),
    full: t('每首歌都有火花、彩帶與雷射。'),
    soft: t('只保留煙霧、彩帶與柔和燈光。'),
    off: t('關閉火花、彩帶、雷射與閃光，只保留煙霧。'),
  }[mode]
  // Chinese and Japanese sentences run on without a space.
  const space = locale() === 'en' || locale() === 'ko' ? ' ' : ''
  return detail + space + t('全場一起應援會累積熱度，滿格時會噴出彩帶與火花。')
}
function preferences() {
  const options = Object.entries(languages)
    .map(
      ([code, name]) =>
        `<option lang="${code}" value="${code}" ${locale() === code ? 'selected' : ''}>${name}</option>`,
    )
    .join('')
  const channel = `<a href="${watch(player.song)}" target="_blank" rel="noopener">YouTube</a>`
  // Named groups, most-used first, so a newcomer can scan for what they need.
  const group = (title: string) => `<h3 class="group">${t(title)}</h3>`
  contents.innerHTML = `
    ${group('一般')}
    <label class="line" for="language">${t('語言')}<select id="language">${options}</select></label>
    <label class="line">${t('開演前提醒')}<input id="enable-preshow" class="switch" type="checkbox" ${preshow.enabled ? 'checked' : ''}></label>
    ${
      venue
        ? `<label class="line">${t('沉靜模式')}<input id="quiet" class="switch" type="checkbox" aria-describedby="quiet-hint" ${venue.quiet ? 'checked' : ''}></label>
    <p class="fine" id="quiet-hint">${t('柔和燈光，觀眾慢搖。播放時介面會淡出，輕觸觀眾席或移動滑鼠即可顯示。')}</p>`
        : ''
    }
    <label class="line">${t('連續播放')}<input id="autonext" class="switch" type="checkbox" ${autoNext ? 'checked' : ''}></label>
    <label class="line">${t('收起影片控制列')}<input id="simple-controls" class="switch" type="checkbox" aria-describedby="controls-hint" ${player.minimal ? 'checked' : ''}></label>
    <p class="fine">${t('收起控制列時會嘗試關閉 CC。要選畫質或字幕，請顯示控制列並使用 YouTube 的設定。')}</p>
    <p class="fine" id="controls-hint">${t('在左下角操作，或按 J、K、L 倒退、播放或暫停、快轉。切換時會重載影片。直接碰觸影片仍可能顯示 YouTube 介面。')}</p>
    ${
      venue
        ? `${group('燈光與特效')}
    <label class="line">${t('環境光跟隨影片')}<input id="ambient" class="switch" type="checkbox" aria-controls="moods" ${venue.blend ? 'checked' : ''}></label>
    ${moodPicker(venue.mood, venue.blend)}
    <label class="line">${t('舞台光束')}<input id="level" type="range" min="0" max="150" value="${venue.level * 100}"></label>
    <label class="line">${t('舞台特效')}<select id="effects" aria-describedby="effects-hint">${effectChoices(venue.effects)}</select></label>
    <p class="fine" id="effects-hint" role="status">${effectsHint(venue.effects)}</p>
    <label class="line">${t('光束掃向觀眾')}<input id="sweeps" class="switch" type="checkbox" aria-describedby="sweeps-hint" ${venue.sweeps ? 'checked' : ''}></label>
    <p class="fine" id="sweeps-hint">${t('舞台前方的燈會轉向觀眾席，只照在影片外圍，不會蓋住影片。')}</p>
    <label class="line">${t('CO2 與低霧')}<input id="smoke" class="switch" type="checkbox" aria-describedby="smoke-hint" ${venue.smoke ? 'checked' : ''}></label>
    <p class="fine" id="smoke-hint">${t('快歌在熱度條滿格與燈光突然變亮時噴 CO2，抒情歌鋪低霧，MC 時不放。開麥克風跟拍時，安靜後的重拍也會觸發。')}</p>
    ${group('應援節拍')}
    <label class="line">${t('應援色波浪')}<input id="color-wave" class="switch" type="checkbox" ${venue.colorWave ? 'checked' : ''}></label>
    <fieldset id="stick-picker"></fieldset>
    <label class="line">${t('片尾拍手、彩帶與暗場')}<input id="finale" class="switch" type="checkbox" ${venue.finale ? 'checked' : ''}></label>
    <label class="line">${t('尾曲安可')}<input id="enable-encore" class="switch" type="checkbox" aria-describedby="encore-hint" ${encoreEnabled ? 'checked' : ''}></label>
    <p class="fine" id="encore-hint">${t('最後一首結束後，按拍手加入安可。關閉安可時，連播會回到第一首。')}</p>
    <div id="rhythm"></div>
    ${group('顯示與舒適')}
    <label class="line">${t('舞台視差')}<input id="parallax" class="switch" type="checkbox" ${venue.parallax ? 'checked' : ''}></label>
    <label class="line">${t('減少動態效果')}<input id="reduce" class="switch" type="checkbox" ${reduced ? 'checked' : ''}></label>`
        : `<p>${t('請啟用 WebGL 2 以使用 3D 舞台。')}</p>`
    }
    ${group('留言')}
    <div id="replay-chat"></div>
    <button id="preview-bubbles" class="secondary">${t('試看前排留言')} · ${t('僅在此裝置顯示')}</button>
    ${group('快速上手')}
    <ul class="keys">
      <li>${t('應援')}<span><kbd>1</kbd> – <kbd>4</kbd></span></li>
      <li>${t('播放或暫停')}<kbd>K</kbd></li>
      <li>${t('倒退或快轉 10 秒')}<span><kbd>J</kbd> <kbd>L</kbd></span></li>
      <li>${t('隱藏介面')}<kbd>H</kbd></li>
      <li>${t('關閉選單')}<kbd>Esc</kbd></li>
    </ul>
    <p class="fine">${t('長按揮棒或拍手可以連續應援。')}</p>
    <button id="replay-guide" class="secondary">${t('重看新手導覽')}</button>
    <p class="fine">${t('LumiLive 是虛擬演唱會場館。影音由 {0} 提供。', channel)}</p>
    <p><a href="/privacy.html#${locale()}" target="_blank" rel="noopener">${t('隱私權政策')}</a> · <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">${t('YouTube 服務條款')}</a></p>`
  const language = el<HTMLSelectElement>('#language')
  el('#replay-guide').onclick = () => {
    closePanel()
    guide.restart()
  }
  el('#preview-bubbles').onclick = () => {
    closePanel()
    if (el('#live-chat')?.offsetWidth) el('#chat-close').click()
    audience.preview()
  }
  language.onchange = () => {
    setLocale(language.value)
    notice('')
    applyLanguage()
    el('#heading').replaceChildren(createElement(Settings), t('場館設定'))
    preferences()
    el('#language').focus({ preventScroll: true })
  }
  el<HTMLInputElement>('#simple-controls').onchange = (e) =>
    player.setMinimal((e.target as HTMLInputElement).checked)
  el<HTMLInputElement>('#autonext').onchange = (e) => (autoNext = (e.target as HTMLInputElement).checked)
  el<HTMLInputElement>('#enable-preshow').onchange = (e) => preshow.setEnabled((e.target as HTMLInputElement).checked)
  replay.mount(el('#replay-chat'))
  if (!venue) return
  venue.rhythm.mount(el('#rhythm'))
  mountStickPicker()
  el<HTMLInputElement>('#color-wave').onchange = (e) => (venue!.colorWave = (e.target as HTMLInputElement).checked)
  el<HTMLInputElement>('#finale').onchange = (e) => {
    venue!.finale = (e.target as HTMLInputElement).checked
    if (!venue!.finale && finaleTimer) finishFinale()
  }
  el<HTMLInputElement>('#enable-encore').onchange = (e) => {
    encoreEnabled = (e.target as HTMLInputElement).checked
    if (!encoreEnabled) venue!.stopEncore()
  }
  el<HTMLInputElement>('#quiet').onchange = (e) => (venue!.quiet = (e.target as HTMLInputElement).checked)
  const picker = el('#moods')
  tabLight?.render()
  el<HTMLInputElement>('#ambient').onchange = (e) => {
    venue!.blend = (e.target as HTMLInputElement).checked
    picker.hidden = !venue!.blend
    if (!venue!.blend) tabLight?.stop()
  }
  picker.onchange = (e) => {
    if ((e.target as HTMLInputElement).name !== 'mood') return
    const mood = (e.target as HTMLInputElement).value as Mood
    venue!.mood = mood
    el('#mood-name').textContent = t(moods[mood][0])
    el('#mood-hint').hidden = mood !== 'auto'
    if (mood !== 'auto') tabLight?.stop()
    else tabLight?.render()
  }
  el<HTMLInputElement>('#level').oninput = (e) =>
    (venue!.level = Number((e.target as HTMLInputElement).value) / 100)
  el<HTMLSelectElement>('#effects').onchange = (e) => {
    venue!.effects = (e.target as HTMLSelectElement).value as EffectMode
    if (venue!.effects === 'off' && finaleTimer) finishFinale()
    el('#effects-hint').textContent = effectsHint(venue!.effects)
  }
  el<HTMLInputElement>('#parallax').onchange = (e) =>
    (venue!.parallax = (e.target as HTMLInputElement).checked)
  el<HTMLInputElement>('#sweeps').onchange = (e) => (venue!.sweeps = (e.target as HTMLInputElement).checked)
  el<HTMLInputElement>('#smoke').onchange = (e) => (venue!.smoke = (e.target as HTMLInputElement).checked)
  el<HTMLInputElement>('#reduce').onchange = (e) => {
    venue!.reduced = reduced = (e.target as HTMLInputElement).checked
    document.body.classList.toggle('reduced', reduced)
    if (reduced && finaleTimer) finishFinale()
  }
}
function openPanel(which: string) {
  if (opened === which) {
    closePanel()
    return
  }
  if (opened === 'songs') playlist.unmount()
  // The last first-visit tip points at these two menus.
  if (which === 'beat') guide.done(1)
  if (which === 'views' || which === 'beat') guide.done(2)
  previousFocus = el('[data-panel="' + which + '"]')
  for (const button of document.querySelectorAll<HTMLElement>('[data-panel]'))
    button.ariaExpanded = String(button === previousFocus)
  opened = which
  panel.classList.toggle('song-menu', which === 'songs')
  panel.classList.toggle('dock-menu', which === 'views' || which === 'beat' || which === 'colors')
  panel.classList.toggle('tool-menu', which === 'prefs' || which === 'join')
  panel.hidden = false
  contents.scrollTop = 0
  contents.replaceChildren()
  const titles: Record<string, string> = {
    join: room.self ? t('我的座位') + ' · ' + seat(room.self.seat) : t('登入入場'),
    songs: t('演出歌單'),
    views: t('切換視角'),
    prefs: t('場館設定'),
    colors: t('全場螢光棒'),
    beat: t('螢光棒顏色與節拍'),
  }
  el('#heading').textContent = titles[which]
  if (which === 'songs') el('#heading').prepend(createElement(ListMusic))
  if (which === 'prefs') el('#heading').prepend(createElement(Settings))
  if (which === 'join') el('#heading').prepend(createElement(room.nickname ? UserRound : Ticket))
  el('#close').focus({ preventScroll: true })
  if (which === 'join') renderJoin()
  room.observe(which === 'join')
  if (which === 'prefs') preferences()
  if (which === 'colors' && venue) {
    contents.innerHTML = '<fieldset id="stick-picker" class="quick-colors"></fieldset>'
    mountStickPicker()
  }
  if (which === 'beat' && venue) {
    contents.innerHTML = '<fieldset id="stick-picker"></fieldset><div id="rhythm"></div><p class="fine"></p>'
    mountStickPicker()
    venue.rhythm.mount(el('#rhythm'))
    el('#contents > .fine').textContent = t('重拍時一起抬手。沉靜模式每兩拍換邊。')
  }
  if (which === 'songs') {
    // Size the popover before the playlist scrolls to the playing chapter.
    layout.measure()
    showPrograms()
  }
  if (which === 'views' && venue) {
    if (venue.firstPerson) {
      contents.innerHTML =
        '<label class="line">' +
        t('視線高度') +
        '<input id="lift" type="range" min="32" max="116" step="2" value="' +
        Math.round(venue.lift * 100) +
        '" /></label>'
      el<HTMLInputElement>('#lift').oninput = (e) => {
        venue!.lift = Number((e.target as HTMLInputElement).value) / 100
      }
    }
    choices(
      views.slice(0, seatStart).map((v, i) => ({
        title: t(v.name),
        subtitle: !i && room.self ? seat(room.self.seat) + ' · ' + t('我的座位') : t(v.note),
      })),
      venue.view,
      (i) => {
        venue!.view = i
        el('#view span').textContent = t(views[i].name)
      },
    )
    seatPicker()
    contents.insertAdjacentHTML(
      'beforeend',
      '<p class="fine">' + t(venue.seated ? '已鎖定座位視角' : '拖曳舞台兩側或螢光海，就能左右探身。') + '</p>',
    )
  }
  // Fit the iframe and the newly opened panel in the same turn. Otherwise
  // the old player can still own pointer input where a camera button appears.
  layout.measure()
}
for (const btn of document.querySelectorAll<HTMLElement>('[data-panel]')) {
  btn.setAttribute('aria-controls', 'panel')
  btn.ariaExpanded = 'false'
  btn.onclick = () => openPanel(btn.dataset.panel!)
}
el('#close').onclick = () => closePanel()
el('#arena').addEventListener('click', () => {
  if (opened) closePanel()
})
function controls(hide: boolean) {
  if (opened) closePanel()
  el('header').hidden = el('footer').hidden = hide
  el('#show').hidden = !hide
  if (hide) el('#show').focus({ preventScroll: true })
}
el('#show').onclick = () => controls(false)
el('#hide').onclick = () => controls(true)
document.addEventListener('keydown', (e) => {
  if (e.isComposing || (e.target instanceof Element && e.target.closest('#live-chat, #direct-chat'))) return
  if (e.key === 'Escape') {
    if (opened) closePanel()
    else controls(false)
    return
  }
  if (
    e.repeat ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    (e.target instanceof HTMLInputElement && !(opened === 'beat' && e.key.toLowerCase() === 'h')) ||
    e.target instanceof HTMLSelectElement ||
    e.target instanceof HTMLTextAreaElement ||
    (e.target instanceof HTMLElement && e.target.isContentEditable)
  )
    return
  if (!opened) {
    const key = e.key.toLowerCase()
    if (key === 'k') togglePlayback()
    if (key === 'j') el<HTMLButtonElement>('#rewind').click()
    if (key === 'l') el<HTMLButtonElement>('#forward').click()
  }
  if (e.key.toLowerCase() === 'h') controls(!el('header').hidden)
})
el('#expand').hidden = !document.fullscreenEnabled
el('#expand').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notice(t('此瀏覽器無法進入全螢幕。'))
  }
}
document.addEventListener('fullscreenchange', () => {
  el('#expand').replaceChildren(createElement(document.fullscreenElement ? Minimize : Maximize))
  el('#expand').title = el('#expand').ariaLabel = document.fullscreenElement ? t('退出全螢幕') : t('全螢幕')
})
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    window.removeEventListener('hashchange', followLink)
    window.removeEventListener('popstate', restoreList)
    cancelFinale()
    disposeCheers()
    guide.dispose()
    preshow.dispose()
    notice('')
    controlsBar.dispose()
    disposeQuiet?.()
    playlist.unmount()
    entryAuthorization.switchVideo('')
    replay.dispose()
    tabLight?.dispose()
    venue?.destroy()
    audience.dispose()
    layout.destroy()
    room.destroy()
  })
