import { useHash } from './hooks'
import ProjectList from './ProjectList'
import ProjectDetail from './ProjectDetail'
import Tools from './Tools'
import More from './More'
import Yarn from './Yarn'
import Patterns from './Patterns'

export default function App() {
  const hash = useHash()
  const project = hash.match(/^#\/p\/(\d+)/)
  const page = project ? 'projects' : hash === '#/tools' ? 'tools' : hash === '#/yarn' ? 'yarn' : hash === '#/patterns' ? 'patterns' : hash === '#/more' ? 'more' : 'projects'
  return (
    <>
      <main>
        {project ? <ProjectDetail key={project[1]} id={Number(project[1])} />
          : page === 'tools' ? <Tools />
          : page === 'yarn' ? <Yarn />
          : page === 'patterns' ? <Patterns />
          : page === 'more' ? <More />
          : <ProjectList />}
      </main>
      <nav className="tabs">
        <a href="#/" className={page === 'projects' ? 'on' : ''}>Projects</a>
        <a href="#/yarn" className={page === 'yarn' ? 'on' : ''}>Yarn</a>
        <a href="#/patterns" className={page === 'patterns' ? 'on' : ''}>Patterns</a>
        <a href="#/tools" className={page === 'tools' ? 'on' : ''}>Tools</a>
        <a href="#/more" className={page === 'more' ? 'on' : ''}>More</a>
      </nav>
    </>
  )
}
