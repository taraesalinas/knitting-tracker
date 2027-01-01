/** Where the synced copy lives: a private repository and a token that may read and write its contents. */
export interface SyncConfig { owner: string; repo: string; token: string }

export class GitHubError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

async function call(c: SyncConfig, path: string, init: RequestInit & { raw?: boolean } = {}): Promise<Response> {
  let res: Response
  try {
    res = await fetch(`https://api.github.com/repos/${c.owner}/${c.repo}${path}`, {
      ...init,
      cache: 'no-store', // a cached listing would hide what the other device just saved
      headers: {
        Authorization: `Bearer ${c.token}`,
        Accept: init.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
  } catch {
    throw new GitHubError(0, 'Could not reach GitHub. Check your internet connection.')
  }
  if (res.status === 401) throw new GitHubError(401, 'GitHub did not accept the token. It may have expired or been mistyped.')
  return res
}

const fail = async (res: Response, what: string) =>
  new GitHubError(res.status, `GitHub could not ${what} (${res.status}${await res.json().then((j) => (j?.message ? `: ${j.message}` : ''), () => '')}).`)

/** Confirm the repository exists and the token may write to it. */
export async function checkAccess(c: SyncConfig) {
  const res = await call(c, '')
  if (res.status === 404) throw new GitHubError(404, `The token cannot see ${c.owner}/${c.repo}. Check the repository name and that the token was given access to it.`)
  if (!res.ok) throw await fail(res, 'open the repository')
  const repo = await res.json()
  if (repo.permissions && !repo.permissions.push) throw new GitHubError(403, 'The token can read the repository but not write to it. Give it "Contents: Read and write".')
}

/** Files in a folder, with the version id GitHub needs to replace or delete each one. */
export async function listDir(c: SyncConfig, dir: string): Promise<Record<string, string>> {
  const res = await call(c, dir ? `/contents/${dir}` : '/contents')
  if (res.status === 404) return {} // empty repository or folder not created yet
  if (!res.ok) throw await fail(res, 'list the saved files')
  const items = await res.json()
  return Object.fromEntries((Array.isArray(items) ? items : []).map((i: { name: string; sha: string }) => [i.name, i.sha]))
}

export async function getFile(c: SyncConfig, path: string): Promise<Blob> {
  const res = await call(c, `/contents/${path}`, { raw: true })
  if (!res.ok) throw await fail(res, `download ${path}`)
  return res.blob()
}

const toBase64 = (b: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve((r.result as string).split(',')[1] ?? '')
  r.onerror = () => reject(r.error)
  r.readAsDataURL(b)
})

/** Create a file, or replace it when `sha` is the version being replaced. A 409 or 422 means it changed underneath us. */
export async function putFile(c: SyncConfig, path: string, content: Blob, message: string, sha?: string) {
  const res = await call(c, `/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message, content: await toBase64(content), sha }) })
  if (res.status === 403) throw new GitHubError(403, 'The token is not allowed to save to the repository. Give it "Contents: Read and write".')
  if (!res.ok) throw await fail(res, `save ${path}`)
}

export async function deleteFile(c: SyncConfig, path: string, sha: string) {
  const res = await call(c, `/contents/${path}`, { method: 'DELETE', body: JSON.stringify({ message: `Remove ${path}`, sha }) })
  if (!res.ok && res.status !== 404) throw await fail(res, `remove ${path}`)
}
