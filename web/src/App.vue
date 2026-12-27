<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, RouterView, START_LOCATION, useRoute, useRouter } from 'vue-router'
import AppFooter from '@/components/AppFooter.vue'
import AppHeader from '@/components/AppHeader.vue'
import { useDocumentHead } from '@/composables/useDocumentHead'
import { useStages } from '@/composables/useStages'
import { HOME_PATHS } from '@/i18n/locales'
import { useAuthStore } from '@/stores/auth'
import { useNotificationStore } from '@/stores/notifications'
import { usePreferencesStore } from '@/stores/preferences'

const auth = useAuthStore()
const notifications = useNotificationStore()
const preferences = usePreferencesStore()
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
useDocumentHead()
/** Pied de page rendu une tâche après la première page : sous la ligne de flottaison, il n'alourdit pas son rendu */
const footer = useStages(1, { all: false, after: router.isReady() })
/**
 * Fondu entre les pages, à partir de la deuxième : la première est cachée par l'écran titre, et sans
 * fondu Vue n'a ni classes à poser ni styles à relire (une mise en page forcée de moins au démarrage).
 * Allumé quand on quitte la première, pas à son entrée : sur un appareil occupé elle est là avant le
 * montage de l'application et n'entre jamais, or Vue ne sait pas remplacer une page sans fondu
 * (« out-in ») : la suivante n'arriverait pas.
 */
const pageFade = ref(false)
router.beforeEach((_to, from) => {
  if (from !== START_LOCATION) pageFade.value = true
})

// Cycle de vie de la session : centre de notifications + temps réel
watch(
  () => auth.user?.id,
  async (id) => {
    if (id) {
      // Langue et thème du compte (choisis éventuellement sur un autre appareil)
      const saved = auth.user?.preferences
      if (saved) {
        await preferences.adoptAccount(saved)
        if (route.meta.homeLocale && route.meta.homeLocale !== preferences.locale) await router.replace(HOME_PATHS[preferences.locale])
      }
      // Compte en attente de validation : ni centre de notifications ni temps réel (espace membres)
      if (auth.user?.approved) {
        await notifications.load().catch(() => undefined)
        await notifications.connectRealtime()
      }
    } else {
      notifications.reset()
    }
  },
)
</script>

<template>
  <AppHeader />
  <i18n-t v-if="auth.user?.twoFactorSetupRequired" keypath="app.twoFactorBanner" tag="p" class="tfa-banner" role="alert" scope="global">
    <template #link>
      <RouterLink to="/compte/securite">{{ t('app.twoFactorLink') }}</RouterLink>
    </template>
  </i18n-t>
  <i18n-t
    v-else-if="auth.user?.passkeySetupRequired && route.name !== 'passkey-setup'"
    keypath="app.passkeyBanner"
    tag="p"
    class="tfa-banner"
    role="alert"
    scope="global"
  >
    <template #link>
      <RouterLink :to="{ name: 'passkey-setup' }">{{ t('app.passkeyLink') }}</RouterLink>
    </template>
  </i18n-t>
  <main id="main" tabindex="-1">
    <!-- Fondu entre les pages (désactivé avec les animations, voir main.css) -->
    <RouterView v-slot="{ Component, route: current }">
      <Transition name="page" mode="out-in" :css="pageFade">
        <!-- v-if : avant la première navigation, aucune page (sinon la transition de sortie ne se termine jamais) -->
        <component :is="Component" v-if="Component" :key="current.matched[0]?.path ?? current.path" />
      </Transition>
    </RouterView>
  </main>
  <AppFooter v-if="footer >= 1" />
</template>

<style scoped>
.tfa-banner {
  margin: 0;
  padding: 0.75rem var(--gutter);
  background: var(--color-accent);
  color: var(--color-on-accent);
  text-align: center;
}

.tfa-banner a {
  color: inherit;
  font-weight: 700;
}
</style>
