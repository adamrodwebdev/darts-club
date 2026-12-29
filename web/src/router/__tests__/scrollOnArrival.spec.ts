import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter, START_LOCATION } from 'vue-router'
import { scrollOnArrival } from '../scrollOnArrival'

const OPENING = 'opening of the site'
const EARLIER_POSITION = { left: 0, top: 2244 }

/** Arrivée à une adresse depuis une autre, ou à l'ouverture du site : où va la page, et ce qu'elle en note */
async function arrive(from: string, to: string, saved: typeof EARLIER_POSITION | null) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: { render: () => null } }] })
  const locationAt = async (address: string) => {
    await router.push(address)
    return router.currentRoute.value
  }
  const left = from === OPENING ? START_LOCATION : await locationAt(from)
  const reached = await locationAt(to)
  return { position: await scrollOnArrival(reached, left, saved), anchorInPlace: reached.meta.anchorInPlace }
}

describe('scrollOnArrival', () => {
  const ANTHEM = { el: '#hymne', top: 72 }
  const TOP = { top: 0 }

  it.each([
    // Aucun défilement : la page est déjà en haut
    ['the site opens on a page', OPENING, '/', null, false, false],
    ['another page comes', '/', '/confidentialite', null, TOP, false],
    ['the link is followed on the page itself', '/', '/#hymne', null, ANTHEM, true],
    ['a shared link opens the site', OPENING, '/#hymne', null, ANTHEM, true],
    // START_LOCATION a pour chemin « / », comme l'accueil : seule cette adresse distingue l'ouverture du site
    ['a shared link opens the site in English', OPENING, '/en#hymne', null, ANTHEM, true],
    ['the other language takes the anchor along', '/#hymne', '/en#hymne', null, ANTHEM, false],
    ['the visitor comes back from another page', '/confidentialite', '/#hymne', EARLIER_POSITION, EARLIER_POSITION, false],
    ['the browser reopens a sleeping tab', OPENING, '/#hymne', EARLIER_POSITION, EARLIER_POSITION, false],
  ])('%s', async (_case, from, to, saved, position, anchorInPlace) => {
    expect(await arrive(from, to, saved)).toEqual({ position, anchorInPlace })
  })
})
