import { useState } from 'react'

// 仅供 DEV 托盘逐帧展示；不读取或写入考勤数据，不依赖 IPC、网络或延时。
type Target = 'start' | 'end'
type Result = 'pending' | 'completed' | 'success' | 'failed' | 'unknown'
const times = { start: '08:12', end: '18:08' }
const scenes = ['日常', '失败', '待核验', '休息日', '已完成', '加载中', '刷新失败'] as const
type Scene = (typeof scenes)[number]
type Job = 'refresh' | 'submit' | 'verify'

interface Sample {
  scene: Scene
  target: Target
  results: Record<Target, Result>
  job: Job | null
  syncedAt: number
}

function at(now: number, offset: number, name: Target) {
  const date = new Date(now)
  const time = times[name]
  date.setDate(date.getDate() + offset)
  return date.setHours(Number(time.slice(0, 2)), Number(time.slice(3)), 0, 0)
}

function sample(scene: Scene, now: number): Sample {
  const results: Sample['results'] = { start: 'pending', end: 'pending' }
  if (scene === '失败') results.start = 'failed'
  if (scene === '待核验') results.start = 'unknown'
  if (scene === '已完成') {
    results.start = 'completed'
    results.end = 'completed'
  }
  if ((scene === '日常' || scene === '刷新失败') && now >= at(now, 0, 'start')) {
    results.start = 'completed'
  }
  return {
    scene,
    target: results.start === 'completed' ? 'end' : 'start',
    results,
    job: null,
    syncedAt: now,
  }
}

function plan(now: number, { results, scene }: Sample) {
  let previous = at(now, -1, 'end')
  if (scene !== '休息日') {
    for (const name of ['start', 'end'] as const) {
      const next = at(now, 0, name)
      if (next <= now) previous = next
      else if (results[name] === 'pending') return { previous, next, label: `今天 ${times[name]}` }
    }
  }
  return { previous, next: at(now, 1, 'start'), label: `明天 ${times.start}` }
}

export function usePreview(now: number) {
  const [data, setData] = useState(() => sample('日常', now))
  const expired = new Date(data.syncedAt).toDateString() !== new Date(now).toDateString()
  const view = expired ? sample('加载中', now) : data
  const { target, results, scene, job } = view
  const loading = scene === '加载中'
  const failed = scene === '刷新失败'
  const busy = job !== null
  const running = job === 'submit' || job === 'verify'

  function card(name: Target) {
    const result = results[name]
    if (loading) return { status: 'loading' } as const
    if (running && name === target) {
      return { status: job === 'verify' ? 'verifying' : 'running' } as const
    }
    const done = result === 'completed' || result === 'success'
    return { status: result, time: done || result === 'pending' ? times[name] : undefined }
  }

  function advance() {
    const timestamp = Date.now()
    if (job === 'refresh') {
      if (loading) setData(sample('日常', timestamp))
      else setData({ ...view, scene: failed ? '日常' : scene, syncedAt: timestamp, job: null })
    } else if (running) {
      // 核验样例只返回既有记录，绝不转入提交路径。
      setData({
        ...view,
        syncedAt: timestamp,
        job: null,
        results: { ...results, [target]: job === 'verify' ? 'completed' : 'success' },
      })
    } else {
      const next = scenes[scenes.indexOf(scene) + 1] ?? scenes[0]
      setData(sample(next, timestamp))
    }
  }

  function select(name: Target) {
    if (!busy && !loading) setData({ ...view, target: name })
  }

  function execute() {
    if (busy || loading || failed) return
    const result = results[target]
    if (result === 'completed' || result === 'success') return
    setData({ ...view, job: result === 'unknown' ? 'verify' : 'submit' })
  }

  function refresh() {
    if (!busy) setData({ ...view, job: 'refresh' })
  }

  let label: string = scene
  if (scene === '待核验' && results.start === 'completed') label = '已核验'
  if (results[target] === 'success') label = '成功'

  return {
    label: busy ? '查看结果' : label,
    target,
    rest: scene === '休息日',
    cards: { start: card('start'), end: card('end') },
    plan: loading ? null : plan(now, view),
    syncedAt: loading ? null : view.syncedAt,
    error: failed || results.start === 'failed',
    unknown: results.start === 'unknown',
    busy,
    loading,
    refreshing: job === 'refresh',
    refreshFailed: failed,
    advance,
    execute,
    refresh,
    select,
  }
}
