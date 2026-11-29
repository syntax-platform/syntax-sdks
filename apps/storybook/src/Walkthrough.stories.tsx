import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button, WalkthroughDialog, WalkthroughPlayer, type WalkthroughSpec } from '@syntax/ui'
import { BrilliantGraph, MathText } from '@syntax/ui/math'
import { solutionScene } from './perpendicular'
import light from './fixtures/perpendicular-walkthrough/light/visual.mp4'
import dark from './fixtures/perpendicular-walkthrough/dark/visual.mp4'
import captions from './fixtures/perpendicular-walkthrough/visual.captions.vtt?url'
import companionTrack from './fixtures/perpendicular-walkthrough/visual.sema.json?url'

const spec: WalkthroughSpec = {
  id: 'perpendicular-through-a-point',
  title: 'Find a perpendicular line through a point',
  lenses: [{
    id: 'visual',
    label: 'Visual',
    video: { light, dark, captionsVtt: captions, companionTrack },
    steps: [
      {
        id: 'slope', label: 'Read the slope', chapter: { start: 0, end: 13.95 },
        caption: 'For every unit to the right, the line drops three units.',
      },
      {
        id: 'rotate', label: 'Turn 90 degrees', chapter: { start: 13.95, end: 29.05 },
        fallbackLines: [<MathText key="slope" text="The perpendicular slope is 1/3." />],
      },
      {
        id: 'translate', label: 'Slide the line through P', chapter: { start: 29.05, end: 43.98 },
        fallbackVisual: <div className="story-geometry"><BrilliantGraph scene={solutionScene} /></div>,
        fallbackLines: [<MathText key="line" text="At P(6, 1), the line is y = x/3 - 1." />],
      },
    ],
  }],
}

const meta = {
  title: 'Learning/Walkthrough',
  component: WalkthroughPlayer,
  args: { spec, autoPlay: false, inline: true },
  argTypes: { spec: { control: false } },
} satisfies Meta<typeof WalkthroughPlayer>
export default meta
type Story = StoryObj<typeof meta>

export const ManimWalkthrough: Story = {}

function DialogExample() {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <Button onClick={() => setOpen(true)}>Show the walkthrough</Button>
      <WalkthroughDialog open={open} spec={spec} autoPlay={false} onClose={() => setOpen(false)} />
    </div>
  )
}

export const InADialog: Story = { render: () => <DialogExample /> }
