import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import PublicEventsCarousel from '@/components/events/PublicEventsCarousel.vue'
import { i18n, loadLocaleMessages } from '@/i18n'
import { scrollOnArrival } from '@/router/scrollOnArrival'
import HomeView from '../HomeView.vue'

/** Le site ouvert à `address` : le routeur y va de lui-même une fois installé */
function createHomeRouter(address = '/') {
  const history = createMemoryHistory()
  history.replace(address)
  return createRouter({ history, routes: [{ path: '/:p(.*)*', component: HomeView }], scrollBehavior: scrollOnArrival })
}

function mountHome(router = createHomeRouter()) {
  return mount(HomeView, { global: { plugins: [createPinia(), router] } })
}

const EVENTS_HEIGHT = 840

/** Accueil ouvert à `address`, dont les rendez-vous n'arrivent qu'avec `deliverEvents` */
async function mountHomeBeforeEvents(address: string) {
  const router = createHomeRouter(address)
  // Dans le document : la cible du lien s'y cherche par son identifiant
  const wrapper = mount(HomeView, {
    attachTo: document.body,
    global: { plugins: [createPinia(), router], stubs: { PublicEventsCarousel: true } },
  })
  await router.isReady()
  await flushPromises()
  const eventsString = () => wrapper.get<HTMLElement>('[aria-labelledby="public-events-title"]').element
  return {
    follow: async (link: string) => {
      await router.push(link)
      await flushPromises()
    },
    eventsAreShown: () => eventsString().style.display !== 'none',
    /** Hymne à `top` du haut de l'écran, plus bas une fois les rendez-vous ouverts (jsdom ne met rien en page) ; renvoie ses lectures */
    placeAnthem: (top: number) =>
      vi
        .spyOn(wrapper.get('#hymne').element, 'getBoundingClientRect')
        .mockImplementation(() => new DOMRect(0, eventsString().style.display === 'none' ? top : top + EVENTS_HEIGHT, 320, 900)),
    deliverEvents: async (count: number) => {
      wrapper.getComponent(PublicEventsCarousel).vm.$emit('loaded', count)
      await flushPromises()
    },
  }
}

describe('HomeView', () => {
  beforeEach(() => {
    // Quitter la page arrête l'hymne, que jsdom ne sait pas jouer ; il ne défile pas non plus
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  })
  afterEach(() => {
    i18n.global.locale.value = 'fr'
    window.history.replaceState(null, '')
    vi.useRealTimers()
    vi.restoreAllMocks()
  })
  enableAutoUnmount(afterEach)

  it('invites visitors to join the club', () => {
    const wrapper = mountHome()

    expect(wrapper.get('h1').text()).toBe('Skull Darts 71')
    expect(wrapper.get('a').text()).toBe('Rejoindre le club')
  })

  it('has the anthem in the page as soon as its link is followed, without waiting for the stages', async () => {
    vi.useFakeTimers()
    const router = createHomeRouter()
    const wrapper = mountHome(router)
    await router.isReady()
    expect(wrapper.find('#hymne').exists()).toBe(false)

    await router.push('#hymne')
    await nextTick()

    expect(wrapper.find('#hymne').exists()).toBe(true)
  })

  describe('when the club events open above the anthem', () => {
    it('keeps it where it is on screen', async () => {
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
      const home = await mountHomeBeforeEvents('/#hymne')
      home.placeAnthem(72)

      await home.deliverEvents(2)

      expect(home.eventsAreShown()).toBe(true)
      expect(scrollBy.mock.calls).toEqual([[0, EVENTS_HEIGHT]])
    })

    it.each([
      ['followed the link', '/'],
      ['opened a shared link', '/#hymne'],
    ])('keeps the place of a visitor who %s and is already reading further down', async (_case, opened) => {
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
      const home = await mountHomeBeforeEvents(opened)
      await home.follow('#hymne')
      home.placeAnthem(-300)

      await home.deliverEvents(2)

      expect(scrollBy.mock.calls).toEqual([[0, EVENTS_HEIGHT]])
    })

    it('does not pull back a visitor who has gone back up', async () => {
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
      const home = await mountHomeBeforeEvents('/#hymne')
      home.placeAnthem(window.innerHeight + 1)

      await home.deliverEvents(2)

      expect(home.eventsAreShown()).toBe(true)
      expect(scrollBy).not.toHaveBeenCalled()
    })

    // Autre langue, retour, onglet rouvert : la position, d'avant, compte déjà la hauteur des rendez-vous.
    // La lire suffirait à la fausser : le navigateur la réduirait à la page encore courte
    it('leaves alone, without a look at it, a page reached from another one', async () => {
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
      const home = await mountHomeBeforeEvents('/en#hymne')
      await home.follow('/#hymne')
      const anthemPosition = home.placeAnthem(72)

      await home.deliverEvents(2)

      expect(home.eventsAreShown()).toBe(true)
      expect(anthemPosition).not.toHaveBeenCalled()
      expect(scrollBy).not.toHaveBeenCalled()
    })

    it('leaves alone, without a look at it, a page that the browser puts back where it was', async () => {
      window.history.replaceState({ scroll: { left: 0, top: 2244 } }, '')
      const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
      const home = await mountHomeBeforeEvents('/#hymne')
      const anthemPosition = home.placeAnthem(72)

      await home.deliverEvents(2)

      expect(window.scrollTo).toHaveBeenCalledWith({ left: 0, top: 2244 })
      expect(anthemPosition).not.toHaveBeenCalled()
      expect(scrollBy).not.toHaveBeenCalled()
    })
  })

  it('speaks English while keeping the French lyrics', async () => {
    await loadLocaleMessages('en')
    i18n.global.locale.value = 'en'
    vi.useFakeTimers()
    const wrapper = mountHome()
    // Les cordes (dont l'hymne) arrivent une par tâche après le héros
    await vi.runAllTimersAsync()

    expect(wrapper.get('a').text()).toBe('Join the club')
    expect(wrapper.text()).toContain('Verse 1')
    expect(wrapper.get('.lyrics p[lang="fr"]').text()).toContain('La lumière du bar')
  })
})
