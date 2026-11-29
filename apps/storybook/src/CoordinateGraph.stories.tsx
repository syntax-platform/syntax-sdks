import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { BrilliantGraph } from '@syntax/ui/math'
import { givenScene } from './perpendicular'

const meta = {
  title: 'Math/Coordinate graph',
  component: BrilliantGraph,
  args: { scene: givenScene },
  argTypes: { onDragPoint: { control: false }, scene: { control: false } },
} satisfies Meta<typeof BrilliantGraph>
export default meta
type Story = StoryObj<typeof meta>

function PerpendicularExplorer() {
  const [point, setPoint] = useState({ x: 6, y: 1 })
  const intercept = point.y - point.x / 3
  const intersectionX = (-3 - intercept) * 3 / 10
  return (
    <div className="story-geometry">
      <BrilliantGraph
        scene={{
          ...givenScene,
          points: [],
          lines: [
            ...givenScene.lines!,
            { a: 1, b: -3, c: 3 * intercept, color: 'teal' },
          ],
          rightAngles: [{
            vertex: [intersectionX, -3 * intersectionX - 3],
            dir1: [1, -3], dir2: [3, 1], color: 'green',
          }],
        }}
        caption="Move P with the pointer or arrow keys. The new line stays perpendicular."
        draggablePoints={[{ id: 'p', label: 'P', color: 'amber', ...point }]}
        onDragPoint={(_id, x, y) => setPoint({ x, y })}
      />
    </div>
  )
}

export const PerpendicularLines: Story = { render: () => <PerpendicularExplorer /> }

export const ReciprocalCurve: Story = {
  args: {
    caption: 'The branches approach the axes without crossing them.',
    scene: {
      xMin: -4, xMax: 4, yMin: -4, yMax: 4,
      showGrid: true, showAxisNumbers: true,
      curves: [
        { id: 'negative', fn: x => 1 / x, domain: [-4, -0.01], color: 'violet' },
        { id: 'positive', fn: x => 1 / x, domain: [0.01, 4], color: 'violet' },
      ],
    },
  },
  decorators: [(Story) => <div className="story-geometry"><Story /></div>],
}
