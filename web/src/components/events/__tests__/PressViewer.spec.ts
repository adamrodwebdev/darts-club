import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { parseEventPhoto } from '@/models/ClubEvent'
import { PressClipping } from '@/models/PressClipping'
import PressViewer from '../PressViewer.vue'

function clippings(count: number): PressClipping[] {
  return Array.from({ length: count }, (_, n) =>
    PressClipping.from(
      parseEventPhoto({
        id: `p${n}`, thumbUrl: `/api/event-photos/p${n}/thumb`, largeUrl: `/api/event-photos/p${n}/large`, width: 480, height: 640,
        caption: null, uploader: 'Alice', uploadedAt: '2026-11-04T10:00:00+01:00', hidden: false, hiddenBy: null, mine: false,
        press: { outlet: 'La Gazette de la Bresse', publishedOn: '2026-11-03', title: `Article ${n + 1}`, credit: null },
      }),
    ),
  )
}

let wrapper: VueWrapper | null = null

function mountViewer(count = 5): VueWrapper {
  wrapper = mount(PressViewer, {
    props: { clippings: clippings(count), start: 0, eventTitle: 'Halloween Party', rights: { canAddPhotos: true, canAddVideos: false, canModerate: false }, canManage: false },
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

const buttonNamed = (viewer: VueWrapper, name: string): Element => {
  const found = viewer.findAll('button').find((button) => (button.attributes('aria-label') ?? button.text()) === name)
  if (found === undefined) throw new Error(`Aucun bouton « ${name} »`)
  return found.element
}

// jsdom n'ouvre pas les fenêtres : ici, seul leur attribut change
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
    this.open = true
  }
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('PressViewer', () => {
  it.each<[string, (viewer: VueWrapper) => Element]>([
    ['its next arrow', (viewer) => buttonNamed(viewer, 'Coupure suivante')],
    ['an action under the clipping', (viewer) => buttonNamed(viewer, 'Demander le retrait')],
    ['its close button', (viewer) => buttonNamed(viewer, 'Fermer la fenêtre')],
    ['the window itself, after a click on the picture', (viewer) => viewer.get('dialog').element],
    ['nothing, the button that had it being gone', () => document.body],
  ])('turns by one clipping when the focus is on %s', (_, focused) => {
    const viewer = mountViewer()

    const event = press(focused(viewer), 'ArrowRight')

    expect(viewer.emitted('move')).toEqual([[1]])
    expect(event.defaultPrevented).toBe(true)
  })

  it('goes round: before the first clipping comes the last', () => {
    const viewer = mountViewer()

    press(document.body, 'ArrowLeft')
    press(document.body, 'ArrowRight')

    expect(viewer.emitted('move')).toEqual([[4], [0]])
  })

  it('leaves the arrows to a window opened on top', async () => {
    const viewer = mountViewer()
    buttonNamed(viewer, 'Demander le retrait').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await viewer.vm.$nextTick()

    const events = [buttonNamed(viewer, 'Annuler'), document.body].map((focused) => press(focused, 'ArrowRight'))

    expect(viewer.emitted('move')).toBeUndefined()
    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false])
  })

  it.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])('leaves an arrow pressed with %s to the browser', (modifier) => {
    const viewer = mountViewer()

    const event = press(viewer.get('dialog').element, 'ArrowRight', { [modifier]: true })

    expect(viewer.emitted('move')).toBeUndefined()
    expect(event.defaultPrevented).toBe(false)
  })

  it('leaves the arrows alone when there is a single clipping', () => {
    const viewer = mountViewer(1)

    const event = press(viewer.get('dialog').element, 'ArrowRight')

    expect(viewer.emitted('move')).toBeUndefined()
    expect(event.defaultPrevented).toBe(false)
  })

  it('gives the arrows back to the page once closed', () => {
    mountViewer().unmount()
    wrapper = null

    expect(press(document.body, 'ArrowRight').defaultPrevented).toBe(false)
  })
})
