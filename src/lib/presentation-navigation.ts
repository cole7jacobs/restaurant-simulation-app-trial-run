export type PresentationRole = 'student' | 'professor'

export function navigateToPresentationRole(role: PresentationRole) {
  window.location.assign(`/${role}/home`)
}
