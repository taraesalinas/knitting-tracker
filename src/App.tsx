import { useHash } from './hooks'
import ProjectList from './ProjectList'
import ProjectDetail from './ProjectDetail'
import Tools from './Tools'
import Backup from './Backup'

export default function App() {
  const hash = useHash()
  const project = hash.match(/^#\/p\/(\d+)/)
  const page = project ? 'projects' : hash === '#/tools' ? 'tools' : hash === '#/backup' ? 'backup' : 'projects'
  return (
    <>
      <main>
        {project ? <ProjectDetail key={project[1]} id={Number(project[1])} />
          : page === 'tools' ? <Tools />
          : page === 'backup' ? <Backup />
          : <ProjectList />}
      </main>
      <nav className="tabs">
        <a href="#/" className={page === 'projects' ? 'on' : ''}>Projects</a>
        <a href="#/tools" className={page === 'tools' ? 'on' : ''}>Tools</a>
        <a href="#/backup" className={page === 'backup' ? 'on' : ''}>Backup</a>
      </nav>
    </>
  )
}
