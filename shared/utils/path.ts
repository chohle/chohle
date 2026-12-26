/**
 * A path without the slashes at its end. Written as a loop: the pattern
 * /\/+$/ takes quadratic time on a long run of slashes that is not at the end,
 * and the request path is in the hands of whoever sends the request.
 */
export function withoutTrailingSlashes(path: string): string {
  let end = path.length
  while (end > 0 && path.charCodeAt(end - 1) === 47) end--
  return path.slice(0, end)
}
