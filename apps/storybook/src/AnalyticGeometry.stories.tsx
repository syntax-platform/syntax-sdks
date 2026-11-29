import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import {
  Button, CheckBar, ChoiceGroup, CompletionCard, CoursePath, ExplanationModal,
  LessonHeader, LessonShell, SequenceBuilder, StepInspector, StepLedger,
  WorkedSteps, type CoursePathNode, type EvaluationState,
} from '@syntax/ui'
import { BrilliantGraph, gradeAnswer, MathInput, MathText } from '@syntax/ui/math'
import { givenScene, solutionScene } from './perpendicular'

const meta = { title: 'Learning/Analytic geometry' } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const steps = [
  { id: 'read', label: 'Read the given slope', detail: <MathText text="m = -3" /> },
  { id: 'turn', label: 'Find the perpendicular slope', detail: <MathText text="m = 1/3" stackedFractions /> },
  { id: 'substitute', label: 'Substitute the coordinates of P', detail: 'P(6, 1)' },
] as const

const answer = {
  kind: 'line',
  expected: { a: 1, b: -3, c: -3 },
  display: 'y = x/3 - 1',
} as const

function PerpendicularLesson() {
  const [value, setValue] = useState('')
  const [evaluation, setEvaluation] = useState<EvaluationState>('idle')
  const [feedback, setFeedback] = useState('')
  const [explanation, setExplanation] = useState(false)
  const submit = () => {
    if (!value.trim()) return
    const result = gradeAnswer(value, answer)
    setEvaluation(result.correct ? 'correct' : 'incorrect-retry')
    setFeedback(result.correct ? 'That line is perpendicular and passes through P.' : result.feedback ?? 'Try again.')
  }

  return (
    <LessonShell
      className="story-lesson"
      header={<LessonHeader title="A perpendicular through P" stepIndex={0} stepCount={1} />}
      footer={
        <CheckBar
          status={evaluation}
          feedback={feedback}
          primaryLabel="Check"
          primaryDisabled={!value.trim()}
          onPrimary={submit}
          secondaryLabel="Explanation"
          onSecondary={() => setExplanation(true)}
        />
      }
    >
      <div className="story-exercise">
        <p><MathText text="Find the line perpendicular to y = -3x - 3 that passes through P(6, 1)." /></p>
        <div className="story-geometry"><BrilliantGraph scene={evaluation === 'correct' ? solutionScene : givenScene} /></div>
        <MathInput
          label="Equation of the perpendicular line"
          value={value}
          spec={answer}
          evaluation={evaluation}
          onChange={next => {
            setValue(next)
            setEvaluation('idle')
            setFeedback('')
          }}
          onSubmit={submit}
        />
      </div>
      <ExplanationModal
        open={explanation}
        title="Find the perpendicular line"
        onClose={() => setExplanation(false)}
        steps={[
          { title: steps[0].label, body: steps[0].detail },
          { title: steps[1].label, body: steps[1].detail },
          { title: steps[2].label, body: <MathText text="1 = 6/3 + b, so b = -1." stackedFractions /> },
        ]}
      />
    </LessonShell>
  )
}

export const EquationCheck: Story = { render: () => <PerpendicularLesson /> }

function SlopeChoice() {
  const [value, setValue] = useState('')
  const [checked, setChecked] = useState(false)
  return (
    <div className="story-lesson story-exercise">
      <p><MathText text="Which slope is perpendicular to m = -3?" /></p>
      <ChoiceGroup
        label="Perpendicular slope"
        options={[
          { id: 'negative', label: <MathText text="-1/3" stackedFractions /> },
          { id: 'positive', label: <MathText text="1/3" stackedFractions /> },
          { id: 'same', label: '-3' },
        ]}
        selected={value ? [value] : []}
        correctIds={['positive']}
        evaluation={checked ? (value === 'positive' ? 'correct' : 'incorrect-retry') : 'idle'}
        onToggle={id => { setValue(id); setChecked(false) }}
      />
      <Button disabled={!value} onClick={() => setChecked(true)}>Check</Button>
    </div>
  )
}

export const SlopeChoiceCheck: Story = { render: () => <SlopeChoice /> }

function SequenceExample() {
  const [chosen, setChosen] = useState<string[]>([])
  return (
    <div className="story-lesson">
      <SequenceBuilder
        ariaLabel="Steps for finding a perpendicular line"
        pool={[steps[2], steps[0], steps[1]].map(step => ({ id: step.id, label: step.label }))}
        chosen={chosen}
        expectedSlots={3}
        validSequences={[{ steps: steps.map(step => step.id) }]}
        allowSelfTest
        onChange={setChosen}
      />
    </div>
  )
}
export const OrderTheSteps: Story = { render: () => <SequenceExample /> }

function WorkedExample() {
  const [active, setActive] = useState(0)
  return (
    <div className="story-lesson story-exercise">
      <StepInspector steps={steps} activeIndex={active} onSelect={setActive} />
      <WorkedSteps
        activeStep={active}
        onStepChange={setActive}
        steps={steps.map(step => ({ heading: step.label, body: step.detail }))}
      />
      <StepLedger items={steps} activeIndex={active} />
    </div>
  )
}
export const WorkedSolution: Story = { render: () => <WorkedExample /> }

const courseNodes: CoursePathNode[] = [
  { id: 'slope', title: 'Slope and intercepts', status: 'completed' },
  { id: 'parallel', title: 'Parallel lines', status: 'completed', variant: 'branch' },
  { id: 'perpendicular', title: 'Perpendicular lines', status: 'active' },
  { id: 'check', title: 'Geometry checkpoint', status: 'locked', variant: 'milestone', disabled: true },
]

function CourseProgress() {
  const [selected, setSelected] = useState('perpendicular')
  const [complete, setComplete] = useState(false)
  return (
    <div className="story-lesson">
      {complete ? (
        <CompletionCard
          title="Perpendicular lines complete"
          score={{ correct: 3, total: 3 }}
          primaryLabel="Return to course"
          onPrimary={() => setComplete(false)}
        />
      ) : (
        <CoursePath
          nodes={courseNodes}
          selectedId={selected}
          onSelect={setSelected}
          onActivate={id => { if (id === 'perpendicular') setComplete(true) }}
        />
      )}
    </div>
  )
}
export const PathAndCompletion: Story = { render: () => <CourseProgress /> }
