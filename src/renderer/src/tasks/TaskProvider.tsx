import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState
} from 'react'

export type TaskKind = 'listing-import' | 'listing-enrich' | 'appraisal' | 'photo-enrich'
export type TaskStatus = 'running' | 'done' | 'error'

export interface Task<R = unknown> {
  id: string
  kind: TaskKind
  label: string
  status: TaskStatus
  startedAt: number
  finishedAt?: number
  result?: R
  error?: string
  meta?: Record<string, unknown>
}

interface StartOpts<R> {
  kind: TaskKind
  label: string
  meta?: Record<string, unknown>
  run: () => Promise<R>
  onComplete?: (result: R) => void
  onError?: (error: string) => void
}

interface TaskContextValue {
  tasks: Task[]
  startTask: <R>(opts: StartOpts<R>) => string
  findTask: (pred: (t: Task) => boolean) => Task | undefined
  removeTask: (id: string) => void
  clearTask: (id: string) => void
  /**
   * Bumped whenever a background task mutates DB state. Components that
   * load research/collection rows should `useEffect` on this and refresh.
   */
  dataVersion: number
  bumpDataVersion: () => void
}

const TaskContext = createContext<TaskContextValue | null>(null)

export function TaskProvider({ children }: { children: ReactNode }): JSX.Element {
  const [tasks, setTasks] = useState<Task[]>([])
  const [dataVersion, setDataVersion] = useState(0)
  const idCounter = useRef(0)

  const bumpDataVersion = useCallback(() => setDataVersion((v) => v + 1), [])

  const startTask = useCallback(<R,>(opts: StartOpts<R>): string => {
    idCounter.current += 1
    const id = `task-${Date.now()}-${idCounter.current}`
    const task: Task<R> = {
      id,
      kind: opts.kind,
      label: opts.label,
      status: 'running',
      startedAt: Date.now(),
      meta: opts.meta
    }
    setTasks((prev) => [...prev, task as Task])

    void opts.run().then(
      (result) => {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === id ? { ...t, status: 'done', result, finishedAt: Date.now() } : t
          )
        )
        opts.onComplete?.(result)
      },
      (err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err)
        setTasks((prev) =>
          prev.map((t) =>
            t.id === id ? { ...t, status: 'error', error: msg, finishedAt: Date.now() } : t
          )
        )
        opts.onError?.(msg)
      }
    )

    return id
  }, [])

  const findTask = useCallback(
    (pred: (t: Task) => boolean) => tasks.find(pred),
    [tasks]
  )
  const removeTask = useCallback(
    (id: string) => setTasks((prev) => prev.filter((t) => t.id !== id)),
    []
  )
  const clearTask = removeTask

  const value = useMemo<TaskContextValue>(
    () => ({
      tasks,
      startTask,
      findTask,
      removeTask,
      clearTask,
      dataVersion,
      bumpDataVersion
    }),
    [tasks, startTask, findTask, removeTask, clearTask, dataVersion, bumpDataVersion]
  )

  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>
}

export function useTasks(): TaskContextValue {
  const ctx = useContext(TaskContext)
  if (!ctx) throw new Error('useTasks must be used inside <TaskProvider>')
  return ctx
}
