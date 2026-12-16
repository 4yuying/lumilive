import { validLightTrack } from './light-track.ts'
import type { Song } from './player'

export const scenes = {
  auto: '自動',
  blue: '星夜舞台',
  red: '緋紅舞台',
  studio: '藍紫歌回',
  rose: '玫瑰歌回',
  night: '冰藍夜景',
  lilac: '淡紫光廊',
}
export type Scene = keyof typeof scenes
export interface ShowOptions {
  scene?: Scene
  sticks?: string
  name?: string
  lightTrack?: string
}

export function showOptions(params: URLSearchParams): ShowOptions {
  const scene = params.get('scene') ?? ''
  const color = params.get('sticks') ?? ''
  const label = params.get('name')?.trim()
  return {
    lightTrack: validLightTrack(params.get('lights')),
    scene: scene !== 'auto' && Object.hasOwn(scenes, scene) ? (scene as Scene) : undefined,
    sticks: /^[a-f\d]{6}$/i.test(color) ? '#' + color.toLowerCase() : undefined,
    name: label && label.length <= 80 && !/[\u0000-\u001f\u007f]/.test(label) ? label : undefined,
  }
}

export function configure(source: Song, options: ShowOptions): Song {
  const { scene, sticks, name, lightTrack } = options
  const song = { ...source, scene, sticks, name, lightTrack }
  if (scene && scene !== 'auto') {
    if (scene === 'blue' || scene === 'red') {
      song.show = scene
      song.theme = undefined
    } else {
      song.show = 'studio'
      song.theme = scene === 'studio' ? undefined : scene
    }
  }
  return song
}

// Store only validated YouTube IDs and the viewer's presentation choices.
// Never include the pasted embed, tracking parameters or sign-in state.
export function songHash(song: Song, start = song.start) {
  const prefix = song.linked ? (song.portrait ? 'live/portrait/' : 'live/landscape/') : ''
  const params = new URLSearchParams()
  if ((song.duration || song.linked) && start) params.set('t', String(Math.floor(start)))
  if (song.linked) {
    if (song.end) params.set('end', String(song.end))
    if (song.scene && song.scene !== 'auto') params.set('scene', song.scene)
    if (song.sticks) params.set('sticks', song.sticks.slice(1))
    if (song.name) params.set('name', song.name)
    if (song.lightTrack) params.set('lights', song.lightTrack)
  }
  return '#' + prefix + song.id + (params.size ? '?' + params.toString() : '')
}
