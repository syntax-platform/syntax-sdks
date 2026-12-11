import { useEffect, useId, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { DrawEngine, DrawWorkspace, DrawWorkspaceToggle, SplitPane, exportDocumentToPng, type DrawTheme, type DrawWorkspaceProps } from '@syntax/draw'
import { Button } from '@syntax/ui'
import { BrilliantGraph, MathText } from '@syntax/ui/math'
import { givenScene } from './perpendicular'

const meta = {
  title: 'Drawing/Workspace',
  component: DrawWorkspace,
  args: { background: 'dot' },
} satisfies Meta<typeof DrawWorkspace>
export default meta
type Story = StoryObj<typeof meta>

export const GridPaper: Story = {
  render: (args, { globals }) => (
    <DrawWorkspace {...args} theme={globals.theme} className="story-ink" />
  ),
}

export const AlongsideALesson: Story = {
  render: (args, { globals }) => (
    <SplitPane
      theme={globals.theme}
      style={{ height: 640 }}
      defaultOpen
      primary={
        <div className="story-scratch-prompt">
          <p><MathText text="Sketch the perpendicular line through P(6, 1)." /></p>
          <BrilliantGraph scene={givenScene} />
        </div>
      }
      secondary={<DrawWorkspace {...args} theme={globals.theme} background="grid" />}
    />
  ),
}

function LessonDrawingToggle({ theme, args }: { theme: DrawTheme; args: DrawWorkspaceProps }) {
  const [open, setOpen] = useState(false)
  const [engine] = useState(() => new DrawEngine())
  const workspaceId = useId()
  return (
    <section>
      <header className="story-drawing-header">
        <h2>Perpendicular lines</h2>
        <DrawWorkspaceToggle open={open} onOpenChange={setOpen} aria-controls={workspaceId} />
      </header>
      <div id={workspaceId}>
        <SplitPane theme={theme} open={open} onOpenChange={setOpen} style={{ height: 580 }}
          primary={<div className="story-scratch-prompt"><BrilliantGraph scene={givenScene} /></div>}
          secondary={<DrawWorkspace {...args} engine={engine} theme={theme} background="grid" toolbarLayout="docked" />}
        />
      </div>
    </section>
  )
}

export const LessonToggle: Story = {
  render: (args, { globals }) => <LessonDrawingToggle args={args} theme={globals.theme} />,
}

function PngExport({ theme, gridSpacing }: { theme: DrawTheme; gridSpacing?: number }) {
  const [engine] = useState(() => new DrawEngine())
  const [preview, setPreview] = useState<string>()
  const [error, setError] = useState('')
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  async function exportDrawing() {
    setError('')
    try {
      const png = await exportDocumentToPng(engine.getDocument(), {
        theme, background: 'grid', gridSpacing, width: 320, height: 240, scale: 2,
      })
      setPreview(URL.createObjectURL(png))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  return (
    <>
      <DrawWorkspace engine={engine} theme={theme} background="grid" className="story-ink" />
      <Button onClick={() => void exportDrawing()}>Preview PNG</Button>
      {error && <p role="alert">{error}</p>}
      {preview && <img src={preview} width={320} height={240} alt="PNG export preview" />}
    </>
  )
}

export const ExportPng: Story = { render: ({ gridSpacing }, { globals }) => <PngExport theme={globals.theme} gridSpacing={gridSpacing} /> }
