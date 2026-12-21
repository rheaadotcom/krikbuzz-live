import { useContext } from 'react'
import { LiveMatchContext } from './LiveMatchContext'

export function useLiveMatch() {
  const context = useContext(LiveMatchContext)
  if (!context) throw new Error('useLiveMatch must be used within LiveMatchProvider')
  return context
}
