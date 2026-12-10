/**
 * `?shot=1` is how the Worker's headless browser opens a shared remix for its
 * preview card: no banner, buttons or devtools in the picture.
 */
export const shotMode = new URLSearchParams(location.search).has('shot')
