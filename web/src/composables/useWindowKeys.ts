import { onBeforeUnmount, onMounted, type Ref } from 'vue'

/** Ce que fait une touche ; rien pour celles qui ne servent pas ici */
export type KeyActions = (key: string) => (() => void) | undefined

/**
 * Une touche seule fait son action, et rien d'autre. Avec Alt, Ctrl, Cmd ou Maj, elle garde son sens dans
 * le navigateur (page précédente, sélection du texte).
 */
export function actOnKey(event: KeyboardEvent, actions: KeyActions): void {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const action = actions(event.key)
  if (action === undefined) return
  event.preventDefault()
  action()
}

/**
 * Touches d'une fenêtre modale, écoutées sur toute la page : elles sont pour la fenêtre où que soit le focus.
 * Un clic sur l'image ou sur le texte (sur un bouton aussi, dans Safari) le laisse à la fenêtre elle-même, et
 * il se perd avec le bouton qui l'avait (action de l'image quittée, confirmation annulée). Une fenêtre ouverte
 * par-dessus, dans `content`, garde les siennes.
 */
export function useWindowKeys(content: Ref<HTMLElement | null>, actions: KeyActions): void {
  function onKey(event: KeyboardEvent): void {
    if (content.value?.querySelector('dialog')) return
    actOnKey(event, actions)
  }

  onMounted(() => document.addEventListener('keydown', onKey))
  onBeforeUnmount(() => document.removeEventListener('keydown', onKey))
}
