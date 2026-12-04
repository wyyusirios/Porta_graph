const paths = {
  findings:'M9 5h12 M9 12h12 M9 19h12 M2 4l2 2 3-3 M2 11l2 2 3-3 M2 18l2 2 3-3',
  overview: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  repositories: 'M6 3v15h12 M18 3v9H6',
  map: 'M9 3h6v6H9z M3 15h6v6H3z M15 15h6v6h-6z M12 9v3 M6 15v-3h12v3',
  changes: 'M6 6v12 M18 6v12 M9 6h6l-3-3 M15 18H9l3 3 M3 6h6 M15 18h6',
  security: 'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M8 12l3 3 5-6',
  assistant: 'M4 3h16v13H9l-5 5z M8 8h8 M8 12h5',
}
export function NavIcon({ name }) { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={paths[name] ?? paths.assistant} /></svg> }
