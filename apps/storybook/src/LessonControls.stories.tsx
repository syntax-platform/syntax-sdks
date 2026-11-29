import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import {
  Badge, Button, Card, InlineNote, ProgressBar, Segmented, Sema, Spinner,
  StatChip, StatChipBar, Toggle,
} from '@syntax/ui'
import { MathText } from '@syntax/ui/math'

const meta = { title: 'Learning/Lesson controls' } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

function PracticeControls() {
  const [mode, setMode] = useState<'guided' | 'independent'>('guided')
  const [hints, setHints] = useState(true)
  const [completed, setCompleted] = useState(1)
  return (
    <Card className="story-lesson story-exercise">
      <div className="story-controls">
        <h2>Level 1 practice</h2>
        <Sema state={completed === 3 ? 'celebrate' : 'idle'} size={48} />
      </div>
      <ProgressBar value={completed} max={3} label="Exercises completed" showCount />
      <div className="story-controls">
        <Segmented label="Practice mode" value={mode} onChange={setMode}
          options={[{ value: 'guided', label: 'Guided' }, { value: 'independent', label: 'Independent' }]} />
        <span>Show hints <Toggle label="Show hints" checked={hints} onChange={setHints} /></span>
      </div>
      <StatChipBar>
        <StatChip tone="blue" label="Given slope" value={<MathText text="-3" />} />
        <StatChip tone="teal" label="Perpendicular slope" value={<MathText text="1/3" stackedFractions />} />
      </StatChipBar>
      {hints && <InlineNote tone="hint" title="Find the perpendicular slope">Flip the fraction and change its sign.</InlineNote>}
      {completed === 3 ? <Badge tone="success">Practice complete</Badge>
        : <Button onClick={() => setCompleted(completed + 1)}>Complete exercise</Button>}
    </Card>
  )
}

export const Practice: Story = { render: () => <PracticeControls /> }
export const Saving: Story = {
  render: () => (
    <Card className="story-lesson story-controls">
      <span>Saving progress</span><Spinner label="Saving progress" />
    </Card>
  ),
}
