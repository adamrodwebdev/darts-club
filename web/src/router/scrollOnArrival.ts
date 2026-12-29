import { START_LOCATION, type RouterScrollBehavior } from 'vue-router'

/** Hauteur gardée au-dessus de la cible d'une ancre (en-tête collant) */
const ANCHOR_TOP = 72

/**
 * Où la page se place en arrivant. Note aussi, dans `meta.anchorInPlace`, qu'elle va à l'ancre de
 * l'adresse (« /#hymne ») sur la page même : lien suivi sur place, ou adresse ouverte telle quelle.
 * Une position rendue (retour, onglet rouvert) n'en est pas une ; et d'une page à l'autre (autre
 * langue), c'est la page quittée que le routeur fait défiler.
 */
export const scrollOnArrival: RouterScrollBehavior = (to, from, saved) => {
  const opensSite = from === START_LOCATION
  to.meta.anchorInPlace = saved === null && to.hash !== '' && (opensSite || from.path === to.path)

  if (saved !== null) return saved
  // D'un coup, comme le navigateur quand la cible est déjà là : pendant un défilement animé, un
  // contenu arrivé entre-temps la déplacerait sans que l'arrivée suive
  if (to.hash !== '') return { el: to.hash, top: ANCHOR_TOP }
  // Premier chargement : déjà en haut ; défiler forcerait une mise en page pendant le démarrage
  return opensSite ? false : { top: 0 }
}
