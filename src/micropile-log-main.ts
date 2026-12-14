import { mountPierLog } from './pier-ui'
import './styles.css'
import './log.css'

const root = document.querySelector<HTMLElement>('#app')
if (!root) throw new Error('Missing #app')
mountPierLog(root)
