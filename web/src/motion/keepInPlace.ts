/**
 * Applique un changement de la page sans que `element` bouge à l'écran : ce qui s'ouvre au-dessus de
 * lui est rattrapé par le défilement, avant l'image suivante. Un navigateur qui ancre le défilement
 * l'a déjà fait (écart nul) : Chrome sur l'accueil, ni Safari ni Firefox (mesuré le 2026-12-27).
 */
export async function keepInPlace(element: Element, change: () => Promise<void>): Promise<void> {
  const top = element.getBoundingClientRect().top
  await change()
  const moved = element.getBoundingClientRect().top - top
  if (moved !== 0) window.scrollBy(0, moved)
}
