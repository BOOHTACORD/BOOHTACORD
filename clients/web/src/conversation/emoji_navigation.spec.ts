import { expect, it } from 'vitest'
import { neighbor } from './emoji_navigation'

it('stays within each visual row and finds the closest cell in a short last row', () => {
  const cells = [5, 15, 25, 4, 17].map((x, i) => ({ x, y: i < 3 ? 5 : 20 }))
  expect(neighbor(cells, 2, 'ArrowRight')).toBe(2)
  expect(neighbor(cells, 3, 'ArrowLeft')).toBe(3)
  expect(neighbor(cells, 2, 'ArrowDown')).toBe(4)
  expect(neighbor(cells, 4, 'ArrowUp')).toBe(1)
  expect(neighbor(cells, 1, 'ArrowUp')).toBe(1)
  expect(neighbor(cells, 3, 'End')).toBe(4)
  expect(neighbor(cells, 4, 'Home')).toBe(3)
  expect(neighbor(cells, 4, 'Home', true)).toBe(0)
  expect(neighbor(cells, 1, 'End', true)).toBe(4)
})
