type Center = { x: number; y: number }

export function neighbor(cells: Center[], index: number, key: string, ctrl = false): number {
  const origin = cells[index]
  if (!origin) return index
  const rows: number[][] = []
  cells.forEach(({ y }, i) => {
    const row = rows.at(-1)
    if (!row || Math.abs(cells[row[0]].y - y) > 1) rows.push([i])
    else row.push(i)
  })
  const r = rows.findIndex(row => row.includes(index))
  const row = rows[r]
  const col = row.indexOf(index)
  switch (key) {
    case 'Home': return ctrl ? 0 : row[0]
    case 'End': return ctrl ? cells.length - 1 : row[row.length - 1]
    case 'ArrowLeft': return row[col - 1] ?? index
    case 'ArrowRight': return row[col + 1] ?? index
    case 'ArrowUp':
    case 'ArrowDown': {
      const next = rows[r + (key === 'ArrowUp' ? -1 : 1)]
      const distance = (i: number) => Math.abs(cells[i].x - origin.x)
      return next?.reduce((a, b) => distance(a) <= distance(b) ? a : b) ?? index
    }
    default: return index
  }
}

export function reveal(button: HTMLElement, viewport: HTMLElement) {
  const rect = button.getBoundingClientRect()
  const bounds = viewport.getBoundingClientRect()
  const delta = (start: number, end: number, size: number) => start < 0 ? start : Math.max(0, end - size)
  viewport.scrollLeft += delta(rect.left - bounds.left, rect.right - bounds.left, viewport.clientWidth)
  viewport.scrollTop += delta(rect.top - bounds.top, rect.bottom - bounds.top, viewport.clientHeight)
}
