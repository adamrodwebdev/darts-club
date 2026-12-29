import { test, expect, type Locator, type Page } from '@playwright/test'

const clubEvent = {
  slug: 'soiree-cricket-2026-11-14-a1b2c3', title: 'Soirée cricket', description: 'Initiation et tournoi amical.',
  city: 'Saint-Germain-du-Plain', startsAt: '2026-11-14T19:00:00+00:00', endsAt: '2026-11-14T23:00:00+00:00', status: 'prevu', cancelReason: null,
  capacity: 20, going: 7, maybe: 3, full: false, started: false, past: false, poster: null,
}

/**
 * Animations CSS à durée d'un élément (et de ses descendants) : toutes en attente à leur
 * début (« held »), lancées (« playing »), ou un mélange des deux.
 */
async function playback(locator: Locator): Promise<'held' | 'playing' | 'mixed' | 'none'> {
  return locator.evaluate((element) => {
    const held = element
      .getAnimations({ subtree: true })
      .filter((animation) => 'animationName' in animation && animation.timeline === document.timeline)
      .map((animation) => animation.playState === 'paused' && Number(animation.currentTime) === 0)
    if (held.length === 0) return 'none'
    if (held.every(Boolean)) return 'held'
    return held.some(Boolean) ? 'mixed' : 'playing'
  })
}

/** Défilement par script (la molette n'existe pas sur WebKit mobile), comme un visiteur qui amène l'élément à l'écran */
async function bringIntoView(locator: Locator): Promise<void> {
  await locator.evaluate((element) => element.scrollIntoView({ block: 'center' }))
}

/**
 * Appareil occupé : dès que le lien vers l'hymne est dans la page, elle n'obtient plus d'image,
 * et les cordes, qui arrivent une par image, restent à venir.
 */
async function holdBackTheStrings(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const requestFrame = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (callback) => (document.querySelector('a[href="#hymne"]') ? 0 : requestFrame(callback))
  })
}

/** Appareil occupé au démarrage : la page est prête bien avant que l'application soit en place */
async function delayTheApp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scheduler = { yield: () => new Promise((resolve) => setTimeout(resolve, 400)) }
    Object.defineProperty(window, 'scheduler', { configurable: true, value: scheduler })
  })
}

test('landing shows the anthem, the friend band and legal links', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Skull Darts 71')
  await expect(page.getByRole('link', { name: 'Rejoindre le club' }).first()).toBeVisible()

  await page.getByRole('link', { name: /Écouter l’hymne/ }).click()
  await expect(page.getByRole('heading', { name: 'Triple Vingt' })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Écouter l’hymne' })).toBeVisible()
  // Rien n'est téléchargé avant la lecture
  await expect(page.locator('#hymne audio')).toHaveAttribute('preload', 'none')

  await expect(page.getByRole('heading', { name: 'Blind to Deaf' })).toBeAttached()
  await expect(page.getByRole('link', { name: /Leur page Facebook/ })).toHaveAttribute('rel', /noopener/)

  await page.getByRole('link', { name: 'Confidentialité' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Politique de confidentialité')
})

// Lien cliqué dès qu'il apparaît : la corde de l'hymne n'est pas encore dans la page
test('the anthem link leads to the anthem before the rest of the page has arrived', async ({ page }) => {
  await holdBackTheStrings(page)
  await page.goto('/')
  const anthemLink = page.getByRole('link', { name: /Écouter l’hymne/ })
  const anthemTitle = page.getByRole('heading', { name: 'Triple Vingt' })
  await expect(anthemLink).toBeVisible()
  await expect(anthemTitle).not.toBeAttached()

  await anthemLink.click()

  await expect(anthemTitle).toBeInViewport()
})

test('a shared link opens on the anthem, even on a device that is busy at the start', async ({ page }) => {
  await delayTheApp(page)

  await page.goto('/#hymne')

  await expect(page.getByRole('heading', { name: 'Triple Vingt' })).toBeInViewport()
})

// Les rendez-vous du club s'ouvrent au-dessus de l'hymne. « auto » : le navigateur peut retenir la page
// de lui-même ; « none » : il ne le fait pas, comme Safari sur iPhone
for (const overflowAnchor of ['auto', 'none']) {
  test(`the anthem stays in view when the club events arrive after the click (overflow-anchor: ${overflowAnchor})`, async ({ page }) => {
    let deliverEvents = (): void => undefined
    const delivery = new Promise<void>((resolve) => (deliverEvents = resolve))
    await page.route('**/api/public/events', async (route) => {
      await delivery
      await route.fulfill({ json: { items: [clubEvent], past: [] } })
    })
    await page.goto('/')
    await page.evaluate((anchoring) => document.documentElement.style.setProperty('overflow-anchor', anchoring), overflowAnchor)
    const anthemTitle = page.getByRole('heading', { name: 'Triple Vingt' })
    await page.getByRole('link', { name: /Écouter l’hymne/ }).click()
    await expect(anthemTitle).toBeInViewport()

    deliverEvents()

    await expect(page.getByRole('region', { name: 'Tous les rendez-vous' })).toBeVisible()
    await expect(anthemTitle).toBeInViewport()
  })
}

// Règle du 2026-11-09 : la flèche sur le contenu, la main sur ce qui se clique, la barre dans un champ
test('the cursor shows only what can be clicked', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('cursor', 'default')
  await expect(page.locator('main p').first()).toHaveCSS('cursor', 'default')
  await expect(page.getByRole('link', { name: 'Rejoindre le club' }).first()).toHaveCSS('cursor', 'pointer')
  await expect(page.getByRole('button', { name: 'Écouter l’hymne' })).toHaveCSS('cursor', 'pointer')

  await page.goto('/connexion')
  await expect(page.getByRole('textbox', { name: /mail/i })).toHaveCSS('cursor', 'text')
})

test('the title card paints the club at once, then gives way to the page', async ({ page }) => {
  const response = await page.goto('/')
  // Premier affichage depuis le HTML, avant tout le code
  expect(await response?.text()).toContain('id="title-card"')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Skull Darts 71')
  await expect(page.locator('#title-card')).toHaveCount(0)
})

test('the home page is a guitar neck: strings to strum down, cards to slide along', async ({ page }) => {
  await page.route('**/api/public/events', (route) => route.fulfill({ json: { items: [], past: [] } }))
  await page.goto('/')

  await expect(page.getByText('Gratte ↓ pour passer d’une corde à l’autre, glisse ← → sur chacune.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'L’esprit du club' })).toBeAttached()
  const pillars = page.getByRole('list', { name: 'Ce que propose le club', exact: true })
  await expect(pillars.getByRole('listitem')).toHaveCount(3)

  // Les onze parties de l'hymne tiennent sur une seule corde, parcourue avec les flèches
  const parts = page.getByRole('list', { name: 'Parties de l’hymne', exact: true })
  await expect(parts.getByRole('listitem')).toHaveCount(11)
  const anthem = page.locator('#hymne')
  await expect(anthem.getByText('1 / 11')).toBeVisible()
  // Toute la bande à l'écran, cartes et flèches, une fois la page posée (Playwright attend qu'elle ne bouge plus)
  await parts.locator('xpath=..').scrollIntoViewIfNeeded()
  await anthem.getByRole('button', { name: 'Carte suivante' }).click()
  await expect(anthem.getByText('2 / 11')).toBeVisible()
  await expect(parts.getByRole('heading', { name: 'Couplet 1' })).toBeInViewport()
})

test('a rock hand greets whoever reaches the bottom of the page, every time', async ({ page }) => {
  await page.goto('/')
  const hand = page.locator('.rock-hand')
  const footer = page.locator('footer')
  // Cordes montées une par tâche : la page a sa hauteur finale une fois la dernière arrivée
  await expect(page.locator('#rejoindre')).toBeAttached()
  await expect(hand).toHaveClass(/rock-hand--rocking/)
  // Plus haut, elle attend sous le bord sans allonger la page : rien à faire défiler après le pied de page
  await expect.poll(() => playback(hand)).toBe('held')
  const blankBelow = await footer.evaluate((element) => document.documentElement.scrollHeight - (element.getBoundingClientRect().bottom + window.scrollY))
  expect(blankBelow).toBeLessThanOrEqual(1)

  await bringIntoView(footer)
  await expect.poll(() => playback(hand)).toBe('playing')
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(() => playback(hand)).toBe('held')
  await bringIntoView(footer)
  await expect.poll(() => playback(hand)).toBe('playing')
})

test('entrance animations play again each time they come back into view', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#rejoindre')).toBeAttached()
  const hero = page.locator('.hero__text')
  const anthemIntro = page.locator('#hymne .song__intro')
  await expect.poll(() => playback(hero)).toBe('playing')
  // Plus bas, elles attendent leur tour : elles se jouent en arrivant à l'écran…
  await expect.poll(() => playback(anthemIntro)).toBe('held')
  await bringIntoView(anthemIntro)
  await expect.poll(() => playback(anthemIntro)).toBe('playing')
  // … et celles du haut, sorties de l'écran, repartent du début en y revenant
  await expect.poll(() => playback(hero)).toBe('held')
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(() => playback(hero)).toBe('playing')
})

test('the page scrolls freely: no section pulls it back', async ({ page }) => {
  await page.goto('/')
  // Cordes montées une par tâche : la page a sa hauteur finale une fois la dernière arrivée
  await expect(page.locator('#rejoindre')).toBeAttached()
  // Aucun accrochage vertical : seules les bandes horizontales en ont
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType)).toBe('none')
  const snapping = await page.locator('section, footer').evaluateAll((elements) => elements.filter((element) => getComputedStyle(element).scrollSnapAlign !== 'none').length)
  expect(snapping).toBe(0)

  // Pas à pas vers le bas : chaque pas arrive où il doit, rien ne ramène la page en arrière
  for (let step = 1; step <= 10; step++) {
    await page.evaluate(() => window.scrollBy(0, 120))
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(step * 120)
  }
})

test('without animations the rock hand simply stays there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.rock-hand')).toHaveClass(/rock-hand--still/)
})

test('the anthem can be played from any part of the song', async ({ page }) => {
  await page.goto('/')
  const audio = page.locator('#hymne audio')
  const chorus = page.getByRole('button', { name: 'Écouter « Refrain » à partir de 1:40' })

  await chorus.click()
  await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => Math.round(element.currentTime))).toBeGreaterThanOrEqual(100)
  await expect(page.getByRole('listitem').filter({ has: chorus })).toHaveAttribute('aria-current', 'time')
  await expect(page.getByRole('slider', { name: 'Position dans l’hymne' })).toHaveAttribute('aria-valuetext', /^1:4\d sur 5:55$/)

  await page.getByRole('button', { name: 'Mettre en pause' }).click()
  await expect(page.getByRole('button', { name: 'Écouter l’hymne' })).toBeVisible()
})
