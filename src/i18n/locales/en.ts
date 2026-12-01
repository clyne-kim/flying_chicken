/**
 * 영어 (기본 · 대체 언어). 모든 키의 기준이다 (GDD 9.3).
 * - {name} 은 값이 들어갈 자리
 * - ".one" / ".other" 로 끝나는 키는 복수형 (Intl.PluralRules)
 * - 한·중·일 문장은 단어 사이 공백이 없어 자동 줄바꿈이 안 되므로 \n 을 직접 넣는다
 */
export const en = {
  'common.back': 'Back',
  'common.settings': 'Settings',
  'common.retry': 'Retry',
  'common.stages': 'Stages',
  'common.pause': 'Pause',

  'title.tap': 'Tap to start',

  'select.area.farm': 'Farm Yard',
  'select.area.barn': 'Barn',
  'select.area.sunset': 'Sunset Hill',
  'select.play': 'PLAY',

  'game.stage': 'Stage {n}',
  'game.shots': 'Shots {n}',
  'game.bounces': 'BOUNCES',
  'game.empty.title': 'Out of drumsticks!',
  'game.empty.sub': 'Mom needs a snack to fly.',
  'game.empty.ad': 'Watch ad · +10',
  'game.empty.wait': 'or wait · next one in {time}',
  'game.empty.adFailed': "Couldn't load an ad. Try again soon.",
  'game.newGimmick': 'NEW GIMMICK',
  'game.gotIt': 'Got it!',
  'game.previewDrop.tag': 'NEW CHALLENGE',
  'game.previewDrop.title': 'Shorter guide!',
  'game.previewDrop.text.one': 'The dotted line now shows\nonly {count} bounce.\nPredict the rest yourself!',
  'game.previewDrop.text.other': 'The dotted line now shows\nonly {count} bounces.\nPredict the rest yourself!',
  'game.paused': 'Paused',
  'game.resume': 'Resume',
  'chip.next': '+1 in {time}',

  'gimmick.trampoline.title': 'Trampoline',
  'gimmick.trampoline.text': "Bounce off it for free —\nit doesn't use up your bounces.",
  'gimmick.straw.title': 'Straw wall',
  'gimmick.straw.text': 'Touch it and the flight ends.\nFly around it!',
  'gimmick.fence.title': 'Fence',
  'gimmick.fence.text': 'Breaks after one bounce.\nFly right through the gap it leaves.',
  'gimmick.portal.title': 'Nest portal',
  'gimmick.portal.text': 'Fly into one nest,\npop out of its twin.',
  'gimmick.corn.title': 'Corn',
  'gimmick.corn.text': 'Eat it for +1 bounce\non this shot.',
  'gimmick.fox.title': 'Fox',
  'gimmick.fox.text': 'Keep away from the fox!\nTouching it ends the flight.',

  'result.stage': 'STAGE {n}',
  'result.hatched': 'Hatched!',
  'result.allHatched': 'All hatched!',
  'result.cleared.one': 'Cleared with {count} bounce',
  'result.cleared.other': 'Cleared with {count} bounces',
  'stars.goal.one': '{count} bounce or fewer',
  'stars.goal.other': '{count} bounces or fewer',
  'result.firstClear': 'First clear',
  'result.newBest': 'New best!',
  'result.next': 'Next stage',

  'settings.theme': 'Theme',
  'settings.theme.system': 'System',
  'settings.theme.light': 'Light',
  'settings.theme.dark': 'Dark',
  'settings.language': 'Language',
  'settings.language.auto': 'Auto',
  'settings.sound': 'Sound',
  'settings.music': 'Music',
  'settings.vibration': 'Vibration',
  'settings.on': 'On',
  'settings.off': 'Off',
  'settings.reset': 'Reset progress',
  'settings.reset.confirm': 'Tap again to reset',
  'settings.reset.done': 'Progress reset',
  'settings.reset.note': 'Clears stars, stages and drumsticks.',
} as const;

export type MessageKey = keyof typeof en;
export type Messages = Record<MessageKey, string>;
