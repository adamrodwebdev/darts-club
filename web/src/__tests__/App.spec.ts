import { h } from 'vue'
import { createPinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '../App.vue'

function createTwoPageRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => h('h1', 'Accueil') } },
      { path: '/suite', component: { render: () => h('h1', 'Page suivante') } },
      // Liens de l'en-tête et du pied de page
      { path: '/:other(.*)*', component: { render: () => h('h1', 'Autre page') } },
    ],
  })
}

/** Application montée avec le vrai fondu entre les pages (remplacé par défaut dans les tests) */
function mountApp(router: ReturnType<typeof createTwoPageRouter>) {
  return mount(App, { global: { plugins: [createPinia(), router], stubs: { transition: false } } })
}

describe('App', () => {
  it('goes from the first page to the next', async () => {
    const router = createTwoPageRouter()
    const wrapper = mountApp(router)
    await router.isReady()
    await vi.waitFor(() => expect(wrapper.get('main').text()).toBe('Accueil'))

    await router.push('/suite')

    await vi.waitFor(() => expect(wrapper.get('main').text()).toBe('Page suivante'))
  })

  // Démarrage sur un appareil occupé : la première navigation finit avant le montage de l'application
  it('goes to the next page when the first one was there before the app was mounted', async () => {
    const router = createTwoPageRouter()
    await router.push('/')
    const wrapper = mountApp(router)
    expect(wrapper.get('main').text()).toBe('Accueil')

    await router.push('/suite')

    await vi.waitFor(() => expect(wrapper.get('main').text()).toBe('Page suivante'))
  })
})
