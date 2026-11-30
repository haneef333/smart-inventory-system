import { createContext } from 'react'

// True inside a tab (Orders, Stock, Analytics): pages then skip their own big title,
// because the tab bar above them already says where you are.
export const EmbeddedContext = createContext(false)
