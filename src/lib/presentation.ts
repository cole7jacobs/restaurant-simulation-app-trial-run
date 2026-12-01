export function isPresentationEnvironment() {
  return typeof window !== 'undefined' && window.location.hostname === 'sampleslice-presentation.sampleslice.workers.dev'
}
