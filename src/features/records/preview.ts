import type { ExecutionRecord } from './model'

// 预览入口独占，日期相对本机当天；不连接真实服务或写入记录文件。
export function sampleRecords(now: Date): ExecutionRecord[] {
  const rows: [number, string, ExecutionRecord['trigger'], ExecutionRecord['result'], string?][] = [
    [0, '08:12', 'timer', 'success'],
    [1, '18:08', 'manual', 'success'],
    [1, '08:20', 'wake', 'skipped', '已有有效的上班记录'],
    [2, '18:19', 'startup', 'unknown', '连接中断，结果需要核验。请先查询当日状态，避免重复提交。'],
    [2, '08:16', 'timer', 'failed', '无法连接考勤服务，请检查企业网络。'],
    [3, '18:23', 'wake', 'success'],
    [3, '08:30', 'startup', 'missed', '已超出上班有效窗口'],
    [5, '17:51', 'timer', 'success'],
  ]
  return rows.map(([offset, time, trigger, result, reason], i) => {
    const day = new Date(now)
    day.setDate(now.getDate() - offset)
    const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()]
      .map(value => String(value).padStart(2, '0'))
      .join('-')
    return {
      id: `sample-${i}`,
      date,
      executedAt: `${date}T${time}:00+08:00`,
      shift: time < '12:00' ? 'arrival' : 'departure',
      trigger,
      result,
      reason: reason ?? null,
    }
  })
}
