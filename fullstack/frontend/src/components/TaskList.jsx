import { useCallback, useEffect, useState } from 'react'
import { addTask, deleteTask, getTasksForDate, updateTask } from '../api/client'
import Icon from './Icon'

// Tasks for one day, with a box to add another. Used on Home (today) and the Calendar.
export default function TaskList({ date, onChange, emptyText = 'Nothing planned for this day.' }) {
  const [tasks, setTasks] = useState(null)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => getTasksForDate(date).then(setTasks).catch(() => setTasks([])), [date])
  useEffect(() => { setTasks(null); load() }, [load])

  const changed = () => { load(); onChange?.() }

  async function add(e) {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    try {
      await addTask({ task_date: date, title: title.trim() })
      setTitle('')
      changed()
    } finally {
      setBusy(false)
    }
  }

  async function toggle(t) {
    await updateTask(t.id, { is_done: !t.is_done })
    changed()
  }

  async function remove(t) {
    await deleteTask(t.id)
    changed()
  }

  return (
    <div className="task-list">
      {tasks && tasks.length === 0 && <p className="muted small">{emptyText}</p>}
      {tasks && tasks.length > 0 && (
        <ul>
          {[...tasks].sort((a, b) => a.is_done - b.is_done).map(t => (
            <li key={t.id} className={t.is_done ? 'done' : ''}>
              <label>
                <input type="checkbox" checked={!!t.is_done} onChange={() => toggle(t)} />
                <span>{t.title}</span>
              </label>
              <button type="button" className="icon-btn" onClick={() => remove(t)} aria-label={`Delete task: ${t.title}`}>
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="inline-form">
        <label className="sr-only" htmlFor={`task-${date}`}>New task</label>
        <input
          id={`task-${date}`}
          className="field-input"
          placeholder="Add a task…"
          value={title}
          onChange={e => setTitle(e.target.value)}
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary" disabled={busy || !title.trim()}>Add</button>
      </form>
    </div>
  )
}
