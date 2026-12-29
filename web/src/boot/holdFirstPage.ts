import type { Router } from 'vue-router'
import { afterNextFrame } from '@/time/afterNextFrame'

/**
 * Premier affichage en deux temps : l'en-tête d'abord, la page à l'image suivante (deux tâches
 * courtes au lieu d'une longue, sous l'écran titre ; la page arrive sous l'en-tête, rien ne bouge).
 * Sur un appareil occupé, la page peut être prête avant que l'application soit montée : elle l'attend,
 * sinon le routeur chercherait dans un document vide l'ancre d'une adresse partagée (« /#hymne »).
 * Renvoie la fonction à appeler une fois l'en-tête en place.
 */
export function holdFirstPage(router: Pick<Router, 'beforeResolve'>): () => void {
  let release: () => void = () => undefined
  const headerInPlace = new Promise<void>((resolve) => {
    release = resolve
  })
  const stopHolding = router.beforeResolve(async () => {
    stopHolding()
    await headerInPlace
    await new Promise<void>((resolve) => afterNextFrame(resolve))
  })
  return release
}
