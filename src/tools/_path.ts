// Resolve a tool-supplied path against the working directory and
// refuse anything that escapes the wd. Used by every tool that
// takes a path (read_file, write_file, edit_file, glob, grep, bash).
//
// Accepts both absolute and relative inputs:
//   - relative ('src/foo.ts')  → resolve against wd
//   - absolute inside wd       → use as-is
//   - absolute outside wd      → throw
//   - any path with ../ that escapes wd → throw
//
// Does NOT follow symlinks today. A symlink inside the working
// dir that points outside is not caught by this check. Real
// sandboxing requires container/chroot-level isolation; this is
// the in-process best-effort that catches the obvious cases.

import { resolve, relative, isAbsolute } from 'node:path'

export function safeResolve(workingDir: string, input: string): string {
  const wd = resolve(workingDir)
  const candidate = isAbsolute(input) ? input : resolve(wd, input)
  const rel = relative(wd, candidate)

  // relative(wd, candidate) starts with '..' if candidate is outside
  // wd. It returns an absolute path when wd and candidate are on
  // different roots (Windows drive letters) — also outside.
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(
      `Path '${input}' resolves outside the working directory ` +
      `(${workingDir}). Tools may only touch files inside the wd.`,
    )
  }

  return candidate
}
