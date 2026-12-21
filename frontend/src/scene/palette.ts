// This module loads with the WebGL scene, after the theme stylesheet.
const theme = getComputedStyle(document.documentElement)
export function pigment(name: string) {
  return theme.getPropertyValue('--' + name).trim()
}
