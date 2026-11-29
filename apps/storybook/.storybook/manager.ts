import { addons } from 'storybook/manager-api'
import { create } from 'storybook/theming'

const dark = window.matchMedia('(prefers-color-scheme: dark)').matches
addons.setConfig({
  theme: create({
    base: dark ? 'dark' : 'light',
    brandTitle: 'Syntax SDKs',
    brandUrl: 'https://github.com/syntax-platform/syntax-sdks',
    colorPrimary: '#456dff',
    colorSecondary: dark ? '#a3b5ff' : '#294ed0',
    appBg: dark ? '#141414' : '#f5f5f5',
    appContentBg: dark ? '#1c1c1c' : '#ffffff',
    barBg: dark ? '#1c1c1c' : '#ffffff',
    appBorderColor: dark ? '#424242' : '#dddddd',
    fontBase: 'system-ui, sans-serif',
  }),
})
