import { afterEach, describe, expect, it, vi } from 'vitest'
import { keepInPlace } from '../keepInPlace'

/** Élément dont la position à l'écran se règle à la main (jsdom ne met rien en page) */
function placedElement(top: number) {
  const position = { top }
  const element = document.createElement('section')
  element.getBoundingClientRect = () => new DOMRect(0, position.top, 320, 400)
  return { element, position }
}

describe('keepInPlace', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('scrolls by what opened above the element', async () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
    const { element, position } = placedElement(72)

    await keepInPlace(element, async () => {
      position.top = 912
    })

    expect(scrollBy.mock.calls).toEqual([[0, 840]])
  })

  it('leaves the page alone when the element has not moved', async () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
    const { element } = placedElement(72)

    await keepInPlace(element, () => Promise.resolve())

    expect(scrollBy).not.toHaveBeenCalled()
  })
})
