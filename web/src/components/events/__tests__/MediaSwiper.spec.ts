import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { parseEventPhoto } from '@/models/ClubEvent'
import { galleryItems } from '@/models/Gallery'
import MediaSwiper from '../MediaSwiper.vue'

const SLIDE_WIDTH = 100
/** La bande des photos, qui défile (celle des vignettes a la sienne) */
const BAND = '[role="group"][aria-label="Photos et vidéos"]'

function photos(count: number) {
  return galleryItems(
    Array.from({ length: count }, (_, n) =>
      parseEventPhoto({
        id: `p${n}`, thumbUrl: `/api/event-photos/p${n}/thumb`, largeUrl: `/api/event-photos/p${n}/large`, width: 480, height: 320,
        caption: null, uploader: 'Bob', uploadedAt: `2026-10-10T21:0${n}:00+02:00`, hidden: false, hiddenBy: null, mine: false, press: null,
      }),
    ),
    [],
  )
}

let wrapper: VueWrapper | null = null
/** Les photos où la bande a été envoyée, dans l'ordre */
let bandMoves: number[] = []

/** Le carrousel de la page, ou celui de la fenêtre plein écran, qui montre d'abord la première photo */
function mountSwiper(fullscreen: boolean, count = 5): VueWrapper {
  wrapper = mount(MediaSwiper, {
    props: { items: photos(count), describe: () => 'Photo de la soirée', rights: { canAddPhotos: true, canAddVideos: false, canModerate: false }, canManage: false, fullscreen },
    attachTo: document.body,
  })
  return wrapper
}

/** Une touche telle que le navigateur l'envoie : à l'élément qui a le focus, puis à tout ce qui le contient */
function press(focused: Element, key: string, modifiers: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers })
  focused.dispatchEvent(event)
  return event
}

const bandOf = (swiper: VueWrapper): Element => swiper.get(BAND).element

const buttonNamed = (swiper: VueWrapper, name: string): Element => {
  const found = swiper.findAll('button').find((button) => (button.attributes('aria-label') ?? button.text()) === name)
  if (found === undefined) throw new Error(`Aucun bouton « ${name} »`)
  return found.element
}

// jsdom ne met rien en page, n'anime rien et n'ouvre pas les fenêtres : ici, les animations sont coupées, chaque
// photo fait 100 px de large, la bande défile d'un coup et le dit, et l'image suivante est tout de suite là
beforeAll(() => {
  document.documentElement.dataset.motion = 'off'
  Object.defineProperties(HTMLElement.prototype, {
    offsetWidth: { configurable: true, get: () => SLIDE_WIDTH },
    clientWidth: { configurable: true, get: () => SLIDE_WIDTH },
    scrollWidth: { configurable: true, get: () => Number.MAX_SAFE_INTEGER },
    offsetLeft: { configurable: true, get(this: HTMLElement) { return Number(this.dataset.reelIndex ?? 0) * SLIDE_WIDTH } },
  })
  HTMLElement.prototype.scrollTo = function (this: HTMLElement, options?: ScrollToOptions | number): void {
    if (typeof options !== 'object') return
    this.scrollLeft = options.left ?? 0
    if (this.matches(BAND)) bandMoves.push(this.scrollLeft / SLIDE_WIDTH)
    this.dispatchEvent(new Event('scroll'))
  }
  window.requestAnimationFrame = (draw) => {
    draw(0)
    return 0
  }
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
    this.open = true
  }
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  bandMoves = []
})

describe('MediaSwiper in the full-screen window', () => {
  it.each<[string, (swiper: VueWrapper) => Element]>([
    ['the photo', bandOf],
    ['its next arrow', (swiper) => buttonNamed(swiper, 'Suivante')],
    ['a thumbnail', (swiper) => buttonNamed(swiper, 'Photo 4 sur 5')],
    ['an action under the photo', (swiper) => buttonNamed(swiper, 'Demander le retrait')],
    ['nothing, or the window itself, after a click on the title', () => document.body],
  ])('moves by one photo, once, when the focus is on %s', async (_, focused) => {
    const swiper = mountSwiper(true)

    const event = press(focused(swiper), 'ArrowRight')
    await swiper.vm.$nextTick()

    expect(bandMoves).toEqual([1])
    expect(swiper.emitted('move')).toEqual([[1]])
    expect(event.defaultPrevented).toBe(true)
  })

  it('goes to the last photo and back to the first, wherever the focus is', async () => {
    const swiper = mountSwiper(true)

    press(document.body, 'End')
    await swiper.vm.$nextTick()
    press(document.body, 'ArrowLeft')
    await swiper.vm.$nextTick()
    press(document.body, 'Home')
    await swiper.vm.$nextTick()

    expect(swiper.emitted('move')).toEqual([[4], [3], [0]])
  })

  it('leaves the arrows to a window opened on top', async () => {
    const swiper = mountSwiper(true)
    buttonNamed(swiper, 'Demander le retrait').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await swiper.vm.$nextTick()

    const events = [buttonNamed(swiper, 'Annuler'), document.body].map((focused) => press(focused, 'ArrowRight'))
    await swiper.vm.$nextTick()

    expect(swiper.emitted('move')).toBeUndefined()
    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false])
  })

  it('gives the arrows back to the page once closed', () => {
    mountSwiper(true).unmount()
    wrapper = null

    expect(press(document.body, 'ArrowRight').defaultPrevented).toBe(false)
  })
})

describe('MediaSwiper on the page', () => {
  it('moves by one photo when the focus is on the photo', async () => {
    const swiper = mountSwiper(false)

    const event = press(bandOf(swiper), 'ArrowRight')
    await swiper.vm.$nextTick()

    expect(swiper.emitted('move')).toEqual([[1]])
    expect(event.defaultPrevented).toBe(true)
  })

  it.each<[string, (swiper: VueWrapper) => Element]>([
    ['elsewhere on the page', () => document.body],
    ['a thumbnail', (swiper) => buttonNamed(swiper, 'Photo 4 sur 5')],
  ])('leaves the arrows to the page when the focus is on %s', async (_, focused) => {
    const swiper = mountSwiper(false)

    const event = press(focused(swiper), 'ArrowRight')
    await swiper.vm.$nextTick()

    expect(swiper.emitted('move')).toBeUndefined()
    expect(event.defaultPrevented).toBe(false)
  })
})

describe.each([
  ['in the full-screen window', true],
  ['on the page', false],
])('MediaSwiper %s', (_, fullscreen) => {
  it.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])('leaves an arrow pressed with %s to the browser', async (modifier) => {
    const swiper = mountSwiper(fullscreen)

    const event = press(bandOf(swiper), 'ArrowRight', { [modifier]: true })
    await swiper.vm.$nextTick()

    expect(swiper.emitted('move')).toBeUndefined()
    expect(event.defaultPrevented).toBe(false)
  })
})
