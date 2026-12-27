import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { holdFirstPage } from '../holdFirstPage'

/** Site dont le démarrage est retenu : la page affichée, et l'en-tête à mettre en place à la main */
function openSite() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:page(.*)*', name: 'page', component: { render: () => null } }] })
  const headerInPlace = holdFirstPage(router)
  return { router, headerInPlace, pageShown: () => router.currentRoute.value.name === 'page' }
}

describe('holdFirstPage', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps the first page for the frame after the header', async () => {
    const site = openSite()
    void site.router.push('/')
    await flushPromises()

    site.headerInPlace()
    await flushPromises()
    expect(site.pageShown()).toBe(false)

    await vi.runAllTimersAsync()
    expect(site.pageShown()).toBe(true)
  })

  // Appareil occupé : la page est prête bien avant que l'application soit en place
  it('makes a page that is ready too early wait for the header', async () => {
    const site = openSite()
    void site.router.push('/')
    await vi.runAllTimersAsync()
    expect(site.pageShown()).toBe(false)

    site.headerInPlace()
    await vi.runAllTimersAsync()
    expect(site.pageShown()).toBe(true)
  })

  it('never holds the pages that follow', async () => {
    const site = openSite()
    void site.router.push('/')
    site.headerInPlace()
    await vi.runAllTimersAsync()

    await site.router.push('/connexion')

    expect(site.router.currentRoute.value.path).toBe('/connexion')
  })
})
