import { useState, useSyncExternalStore } from 'react'
import { connectSync, disconnectSync, getSyncStatus, loadSyncConfig, subscribeSync, syncNow } from './sync'

export default function SyncCard() {
  const status = useSyncExternalStore(subscribeSync, getSyncStatus)
  const config = status.state === 'off' ? null : loadSyncConfig()
  const [repo, setRepo] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const connect = async () => {
    const [owner, name] = repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').split('/')
    if (!owner || !name) { setError('Enter the repository as owner/name, for example taraesalinas/knitting-data.'); return }
    setBusy(true); setError('')
    try { await connectSync({ owner, repo: name, token: token.trim() }); setToken('') }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  return (
    <div className="card">
      <h3>Sync between devices</h3>
      {config ? (
        <>
          <p>Syncing with <b>{config.owner}/{config.repo}</b>.</p>
          <p role="status" className={status.state === 'error' ? 'verdict bad' : 'muted'}>
            {status.state === 'syncing' ? 'Syncing…'
              : status.state === 'error' ? status.error
              : status.lastSynced ? `Last synced ${new Date(status.lastSynced).toLocaleString()}.` : 'Not synced yet.'}
          </p>
          <p className="muted">Syncs when you open the app and a few seconds after each change. If the same project is edited on two devices before they sync, the later save wins.</p>
          <button className="primary wide" disabled={status.state === 'syncing'} onClick={() => syncNow()}>Sync now</button>
          <button className="danger" onClick={() => { if (confirm('Stop syncing on this device? Your data stays here and in the repository.')) disconnectSync() }}>Disconnect</button>
        </>
      ) : (
        <>
          <p className="muted">Keeps your projects, photos, tools and Ravelry data the same on every device by saving a copy to a private GitHub repository you own.</p>
          <details>
            <summary>How to set it up</summary>
            <ol>
              <li>Create a private repository on GitHub, for example <b>knitting-data</b>.</li>
              <li>On GitHub go to Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.</li>
              <li>Under Repository access choose “Only select repositories” and pick that repository.</li>
              <li>Under Permissions → Repository permissions set <b>Contents</b> to “Read and write”.</li>
              <li>Generate the token, copy it, and paste it below. Enter the same two values on each device.</li>
            </ol>
          </details>
          <input placeholder="Repository, e.g. taraesalinas/knitting-data" aria-label="Sync repository" autoCapitalize="none" autoCorrect="off" value={repo} onChange={(e) => setRepo(e.target.value)} />
          <input placeholder="GitHub token" aria-label="GitHub token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          <button className="primary wide" disabled={busy || !repo.trim() || !token.trim()} onClick={connect}>{busy ? 'Connecting…' : 'Connect and sync'}</button>
          {error && <p role="alert" className="verdict bad">{error}</p>}
        </>
      )}
    </div>
  )
}
