// A folder's path as a person reads it: the home folder written as `~`
// (/Users/<name>/Notes → ~/Notes). The front end never asks for the home
// folder, so it is read off the path's own shape: macOS's /Users/<name>, or
// /home/<name> elsewhere. Any other path is shown as given.

const HOME = /^\/(?:Users|home)\/[^/]+(?=\/|$)/;

export function homePath(path: string): string {
  return path.replace(HOME, "~");
}
