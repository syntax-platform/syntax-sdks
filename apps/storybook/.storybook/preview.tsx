import { useLayoutEffect, type ReactNode } from 'react'
import type { Preview } from '@storybook/react-vite'
import '@syntax/ui/styles.css'
import '@syntax/ui/math/styles.css'
import '@syntax/draw/styles.css'
import './preview.css'

function StorySurface({ children, theme, embedded }: {
  children: ReactNode
  theme: 'light' | 'dark'
  embedded: boolean
}) {
  // Graph tokens and dialogs that portal out of the story share this theme.
  useLayoutEffect(() => {
    const root = document.documentElement
    const previous = root.getAttribute('data-theme')
    root.setAttribute('data-theme', theme)
    return () => {
      if (previous === null) root.removeAttribute('data-theme')
      else root.setAttribute('data-theme', previous)
    }
  }, [theme])

  return <main className={embedded ? 'story-surface is-embed' : 'story-surface'}>{children}</main>
}

const preview: Preview = {
  tags: ['autodocs'],
  initialGlobals: { theme: 'light' },
  globalTypes: {
    theme: {
      description: 'Syntax color mode',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [{ value: 'light', title: 'Light' }, { value: 'dark', title: 'Dark' }],
      },
    },
  },
  parameters: { layout: 'fullscreen', backgrounds: { disable: true }, a11y: { test: 'error' } },
  decorators: [
    (Story, context) => (
      <StorySurface theme={context.globals.theme} embedded={context.globals.surface === 'embed'}>
        <Story />
      </StorySurface>
    ),
  ],
}

export default preview
