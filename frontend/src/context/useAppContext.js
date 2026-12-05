import { createContext, useContext } from 'react';

export const ThemeContext = createContext({
  theme: 'dark',
  toggleTheme: () => {},
  setTheme: () => {},
});

export const ToastContext = createContext({
  addToast: () => {},
});

export const useTheme = () => useContext(ThemeContext);
export const useToast = () => useContext(ToastContext);
