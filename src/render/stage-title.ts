/** How long a "STAGE n" title stays up: at least 4 s, the readability floor for short transient text. */
const TITLE_VISIBLE_MS = 4000

export interface StageTitle {
  /** Shows the title for a stage, counting from 0 (stage 1 shows "STAGE 2"). */
  show(stage: number): void
}

export function createStageTitle(container: HTMLElement): StageTitle {
  const title = document.createElement('p')
  title.className = 'stage-title'
  title.setAttribute('aria-live', 'polite') // screen readers announce new stages
  container.append(title)
  let hideTimer: ReturnType<typeof setTimeout> | undefined

  return {
    show(stage) {
      title.textContent = `STAGE ${stage + 1}`
      title.classList.add('visible')
      clearTimeout(hideTimer)
      hideTimer = setTimeout(() => title.classList.remove('visible'), TITLE_VISIBLE_MS)
    },
  }
}
