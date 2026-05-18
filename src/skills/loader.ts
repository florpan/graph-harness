// Discover skills on disk and parse their frontmatter.
//
// A "skill" is a SKILL.md file in a folder named after the skill,
// inside an explicitly-configured skills directory:
//
//   <skillsDir>/<name>/SKILL.md
//
// The skills directory is passed in by the caller — typically from
// the --skills CLI flag or SKILLS_DIR env. If neither is set, the
// caller passes null/skips this entirely and the agent runs with
// no skills loaded.
//
// The file starts with YAML frontmatter that we parse at startup
// (cheap, small) — the body is loaded lazily by the read_skill tool
// only when the agent decides a skill is relevant. This is the
// "progressive disclosure" pattern that lets dozens of skills live
// next to each other without bloating every system prompt.

import { readFileSync, existsSync } from 'node:fs'
import { join, basename } from 'node:path'
import { parse as parseYaml } from 'yaml'

export interface Skill {
  name: string
  description: string
  // Absolute path to the SKILL.md file. Body loaded on demand.
  filePath: string
}

const SKILL_FILE = 'SKILL.md'

interface Frontmatter {
  name?: unknown
  description?: unknown
}

export async function discoverSkills(skillsDir: string): Promise<Skill[]> {
  if (!existsSync(skillsDir)) {
    console.error(`[skills] directory not found: ${skillsDir}`)
    return []
  }

  // Each immediate subdirectory is one skill. We glob for the SKILL.md
  // files rather than reading the directory listing — same result,
  // skips any stray files at the top level.
  const g = new Bun.Glob(`*/${SKILL_FILE}`)
  const skills: Skill[] = []

  for await (const rel of g.scan({ cwd: skillsDir, onlyFiles: true })) {
    const filePath = join(skillsDir, rel)
    const skill = await loadFrontmatter(filePath)
    if (skill) skills.push(skill)
  }

  return skills.sort((a, b) => a.name.localeCompare(b.name))
}

async function loadFrontmatter(filePath: string): Promise<Skill | null> {
  const text = readFileSync(filePath, 'utf8')

  // Frontmatter is the block between two `---` lines at the very top.
  // No frontmatter → skip the skill (it's not in the right shape).
  if (!text.startsWith('---\n') && !text.startsWith('---\r\n')) return null
  const endIdx = text.indexOf('\n---', 4)
  if (endIdx === -1) return null

  const yamlBlock = text.slice(4, endIdx)
  let fm: Frontmatter
  try {
    fm = parseYaml(yamlBlock) as Frontmatter
  } catch (err) {
    console.error(`[skills] ${filePath}: invalid YAML — ${err}`)
    return null
  }

  // Fall back to the directory name when `name:` is missing — same
  // convention Claude Code uses.
  const dirName = basename(filePath.replace(/[\\/]+SKILL\.md$/i, ''))
  const name = typeof fm.name === 'string' && fm.name.length > 0 ? fm.name : dirName
  const description =
    typeof fm.description === 'string' && fm.description.length > 0
      ? fm.description
      : '(no description)'

  return { name, description, filePath }
}

/**
 * Build the short list that gets injected into the system prompt.
 * Each line: `name — description`. Empty array → empty string so
 * callers don't have to special-case it.
 */
export function formatSkillsForPrompt(skills: Skill[]): string {
  if (skills.length === 0) return ''
  const lines = skills.map((s) => `- ${s.name} — ${s.description}`)
  return [
    'Available skills (read_skill to load the body of any one):',
    ...lines,
  ].join('\n')
}

/**
 * Read the body of a named skill. Returns the markdown after the
 * frontmatter (with the closing `---` line consumed).
 */
export function readSkillBody(skill: Skill): string {
  const text = readFileSync(skill.filePath, 'utf8')
  if (!text.startsWith('---\n') && !text.startsWith('---\r\n')) return text
  const endIdx = text.indexOf('\n---', 4)
  if (endIdx === -1) return text
  // Skip past the closing `---` line.
  const after = text.indexOf('\n', endIdx + 4)
  return after === -1 ? '' : text.slice(after + 1)
}
