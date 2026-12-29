import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref, type MaybeRefOrGetter, type Ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useStages } from '../useStages'

function mountStages(total: number, options: { all: MaybeRefOrGetter<boolean>; after?: Promise<unknown> }) {
  let shown: Ref<number> | undefined
  const wrapper = mount(
    defineComponent({
      setup() {
        shown = useStages(total, options)
        return () => null
      },
    }),
  )
  return { wrapper, shown: shown as Ref<number> }
}

/** Une étape, page visible : l'image suivante, puis la tâche */
function nextStage(): void {
  vi.advanceTimersToNextFrame()
  vi.advanceTimersToNextTimer()
}

describe('useStages', () => {
  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(document, 'visibilityState')
  })

  it('adds one stage per task once mounted, each after a frame', () => {
    vi.useFakeTimers()
    const { shown } = mountStages(3, { all: false })
    expect(shown.value).toBe(0)

    // L'image d'abord (la mise en page de l'étape précédente), l'étape ensuite
    vi.advanceTimersToNextFrame()
    expect(shown.value).toBe(0)
    vi.advanceTimersToNextTimer()
    expect(shown.value).toBe(1)
    nextStage()
    nextStage()
    expect(shown.value).toBe(3)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not wait for frames in a background tab, where they are paused', () => {
    vi.useFakeTimers()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    const { shown } = mountStages(2, { all: false })

    vi.advanceTimersToNextTimer()
    expect(shown.value).toBe(1)
    vi.advanceTimersToNextTimer()
    expect(shown.value).toBe(2)
  })

  it('shows everything at once when asked (link to an anchor)', () => {
    vi.useFakeTimers()
    const { shown } = mountStages(3, { all: true })
    expect(shown.value).toBe(3)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('shows the rest at once when an anchor is followed along the way, and no later step runs', async () => {
    vi.useFakeTimers()
    const anchorFollowed = ref(false)
    const { shown } = mountStages(4, { all: () => anchorFollowed.value })
    nextStage()
    expect(shown.value).toBe(1)

    anchorFollowed.value = true
    await nextTick()
    expect(shown.value).toBe(4)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps everything once shown, even when the page no longer points to an anchor', async () => {
    vi.useFakeTimers()
    const anchorFollowed = ref(true)
    const { shown } = mountStages(3, { all: anchorFollowed })

    anchorFollowed.value = false
    await nextTick()
    expect(shown.value).toBe(3)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops when the page goes away', () => {
    vi.useFakeTimers()
    const { wrapper, shown } = mountStages(3, { all: false })
    nextStage()
    vi.advanceTimersToNextFrame()
    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
    expect(shown.value).toBe(1)
  })

  it('waits for the given moment before the first stage (the first page shown)', async () => {
    vi.useFakeTimers()
    let ready = (): void => undefined
    const { shown } = mountStages(1, { all: false, after: new Promise<void>((resolve) => (ready = resolve)) })
    expect(vi.getTimerCount()).toBe(0)

    ready()
    await Promise.resolve()
    nextStage()
    expect(shown.value).toBe(1)
  })

  it('starts all the same when that moment fails (first navigation refused)', async () => {
    vi.useFakeTimers()
    let refuse = (): void => undefined
    const { shown } = mountStages(1, { all: false, after: new Promise<void>((_, reject) => (refuse = () => reject(new Error('refused')))) })

    refuse()
    await Promise.resolve()
    await Promise.resolve()
    nextStage()
    expect(shown.value).toBe(1)
  })

  it('has nothing left to add when an anchor was followed before that moment', async () => {
    vi.useFakeTimers()
    let ready = (): void => undefined
    const anchorFollowed = ref(false)
    const { shown } = mountStages(2, { all: anchorFollowed, after: new Promise<void>((resolve) => (ready = resolve)) })
    anchorFollowed.value = true
    await nextTick()

    ready()
    await Promise.resolve()
    expect(shown.value).toBe(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('never starts once the page has gone away', async () => {
    vi.useFakeTimers()
    let ready = (): void => undefined
    const { wrapper, shown } = mountStages(1, { all: false, after: new Promise<void>((resolve) => (ready = resolve)) })
    wrapper.unmount()

    ready()
    await Promise.resolve()
    expect(vi.getTimerCount()).toBe(0)
    expect(shown.value).toBe(0)
  })
})
