import { lazy } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './features/layout/AppLayout'
import LookupPage from './features/lookup/LookupPage'
import PracticePage from './features/practice/PracticePage'
import StudyPage from './features/study/StudyPage'

// Heavy screens load on demand to keep the first JS download small (§2).
const DecksPage = lazy(() => import('./features/deck/DecksPage'))
const NoteFormPage = lazy(() => import('./features/deck/NoteFormPage'))
const ImportPage = lazy(() => import('./features/import/ImportPage'))
const StatsPage = lazy(() => import('./features/stats/StatsPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const AboutPage = lazy(() => import('./features/about/AboutPage'))

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<StudyPage />} />
          <Route path="practice" element={<PracticePage />} />
          <Route path="lookup" element={<LookupPage />} />
          <Route path="decks" element={<DecksPage />} />
          <Route path="decks/:id" element={<DecksPage />} />
          <Route path="notes/new" element={<NoteFormPage />} />
          <Route path="notes/:id" element={<NoteFormPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="about" element={<AboutPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
